"""Run against a running backend and a disposable PostgreSQL database.

Use --model-port PORT when the backend points SYNTH_LLM_BASE_URL at the
local HTTP fixture on that port. The fixture exercises the provider protocol.
"""

import argparse
import json
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.error import HTTPError
from urllib.request import Request, urlopen


def post(url, route, payload, expected=200):
    request = Request(f"{url}/api/{route}", json.dumps(payload).encode(),
                      {"Content-Type": "application/json"})
    try:
        response = urlopen(request, timeout=60)
    except HTTPError as error:
        response = error
    with response:
        body = json.load(response)
        assert response.status == expected, (route, response.status, body)
        return body


def check(url, model_port):
    def api(route, **fields):
        return post(url, route, fields)

    uid = uuid.uuid4().hex[:12]
    credentials = {"username": f"test_{uid}", "password": uuid.uuid4().hex}
    api("registeruser", **credentials)
    token = api("login", **credentials)["userToken"]
    other = api("registeruser", username=f"other_{uid}", password=uuid.uuid4().hex)
    post(url, "getpatchdetail", {"patchId": str(uuid.uuid4())}, 401)
    post(url, "createpatch", {"userToken": token}, 400)
    catalog = api("listwavetables")
    assert all(len(w["frames"]) >= 2 and w["frames"][0] != w["frames"][-1] for w in catalog)
    initial = api("createpatch", userToken=token, name="FM bass")
    assert initial["patch"]["ampEnvelope"] == initial["graph"]["amplitudeEnvelope"]
    assert initial["patch"]["modEnvelopes"] == initial["graph"]["modEnvelopes"] == {}
    assert [lfo["slot"] for lfo in initial["patch"]["lfos"]] == [1]
    patch_id = initial["patchId"]
    user_patch = {"patchId": patch_id, "userToken": token}
    current = lambda: api("getpatchdetail", **user_patch)["revisionId"]
    run = lambda operations: api("executeagentdesignstep", **user_patch, operations=operations)
    base = current()
    assert base == initial["revisionId"]
    assert any(p["patchId"] == patch_id for p in api("listuserpatches", userToken=token))
    post(url, "getpatchdetail", {**user_patch, "userToken": other["userToken"],
                                 "userId": initial.get("userId", "spoofed")}, 404)
    assert api("listuserpatches", userToken=other["userToken"]) == []

    invalid = [{"op": "setWtPos", "osc": "A", "value": 1.2},
               {"op": "setWtPos", "osc": "B", "value": -0.1}]
    first = run(invalid)
    assert first["result"]["status"] == "rejected"
    errors = first["attempts"][0]["diagnostics"]
    assert [(e["opIndex"], e["field"], e["actual"]) for e in errors] == [(0, "value", 1.2), (1, "value", -0.1)]
    assert all(e["code"] == "InvalidField" and e["expected"] == "0..1" for e in errors)
    assert current() == base

    fm = {"op": "connect", "source": "oscB", "target": "phaseFmA", "depth": 0.5}
    rate = run([dict(fm, target="panA")])
    assert "AudioRateRouteForbidden" in json.dumps(rate["attempts"])
    assert current() == base
    cycle = run([fm, dict(fm, source="oscA", target="phaseFmB")])
    assert cycle["result"]["diagnostics"][0]["cyclePath"] == ["A", "B", "A"]
    assert current() == base

    release = {"op": "setRelease", "envelope": "amp", "value": 0.08}
    sweep = {"op": "connect", "source": "env4", "target": "cutoff", "depth": 0.5}
    double_peak = {"points": [{"x": 0, "y": 0}, {"x": 0.1, "y": 1}, {"x": 0.4, "y": 0.2},
                              {"x": 0.7, "y": 0.8}, {"x": 1, "y": 0}]}
    accepted = run([
        {"op": "setWavetableFormula", "osc": "A", "formula": "sin(x)*(1+w)"},
        fm, release, {"op": "setHold", "envelope": 1, "value": 0.15},
        {"op": "addEnvelope", "envelope": 2},
        {"op": "connect", "source": "env2", "target": "panA", "depth": 0.2},
        {"op": "addEnvelope", "envelope": 4},
        {"op": "setAttack", "envelope": 4, "value": 0.42}, sweep,
        {"op": "removeEnvelope", "envelope": 2},
        {"op": "addLfo", "lfo": 10}, {"op": "setLfoHz", "lfo": 10, "value": 1},
        {"op": "setLfoMode", "lfo": 10, "value": "oneShot"},
        {"op": "setLfoShape", "lfo": 10, "value": double_peak},
        {"op": "connect", "source": "lfo10", "target": "volume", "depth": 1},
    ])
    assert accepted["result"]["status"] == "applied"
    assert current() == accepted["result"]["revisionId"] != base
    graph = accepted["result"]["graph"]
    assert graph["schemaVersion"] == 5
    formula = next(w for w in graph["wavetables"] if w["format"] == "cycleSamples")
    assert len(formula["frames"]) == 17 and all(len(frame) == 256 for frame in formula["frames"])
    assert graph["oscA"]["wavetable"] == {"version": 1, "formula": "sin(x)*(1+w)"}
    assert graph["amplitudeEnvelope"]["holdSeconds"] == 0.15
    assert graph["lfos"][0] == initial["patch"]["lfos"][0]
    assert [lfo["slot"] for lfo in graph["lfos"]] == [1, 10]
    assert graph["lfos"][1] == {"slot": 10, "rateHz": 1, "shape": double_peak, "mode": "oneShot"}
    assert {"source": "lfo10", "target": "volume", "depth": 1} in graph["routes"]
    assert graph["amplitudeEnvelope"]["releaseSeconds"] == 0.08
    assert set(graph["modEnvelopes"]) == {"env4"}
    assert graph["modEnvelopes"]["env4"]["attackSeconds"] == 0.42
    assert all(r["source"] != "env2" for r in graph["routes"])
    assert {k: fm[k] for k in ("source", "target", "depth")} in graph["routes"]
    assert {k: sweep[k] for k in ("source", "target", "depth")} in graph["routes"]
    after = current()
    for session in (first, accepted):
        replay = api("replayagentsession", userToken=token, sessionId=session["sessionId"])
        assert replay["historical"] is True
        assert replay["attempts"][0]["diagnostics"] == session["attempts"][0]["diagnostics"]
        assert replay["attempts"][0]["operations"] == session["attempts"][0]["operations"]
        if session is accepted:
            assert replay["attempts"][0]["graph"] == accepted["result"]["graph"]
        post(url, "replayagentsession", {"userToken": other["userToken"],
                                         "sessionId": session["sessionId"]}, 404)
    assert current() == after
    again = api("login", **credentials)
    reopened = api("getpatchdetail", patchId=patch_id, userToken=again["userToken"])
    assert reopened["revisionId"] == after
    assert reopened["patch"]["ampEnvelope"]["releaseSeconds"] == 0.08
    assert reopened["patch"]["lfos"] == graph["lfos"]
    assert reopened["patch"]["modEnvelopes"] == graph["modEnvelopes"]
    assert reopened["graph"] == graph
    print("PASS: ownership, batch diagnostics, atomic rejection, FM, LFO 10, optional ENV 4, route cleanup and offline replay")

    if model_port:
        calls = []
        waiting_for_edit = threading.Event()
        edit_finished = threading.Event()

        class Model(BaseHTTPRequestHandler):
            def do_POST(self):
                assert self.path == "/v1/chat/completions"
                calls.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
                if len(calls) == 3:
                    waiting_for_edit.set()
                    assert edit_finished.wait(12), "model did not yield to concurrent patch editor"
                ops = invalid if len(calls) == 1 else [{"op": "setWtPos", "osc": "A", "value": 0.3}]
                content = json.dumps({"operations": ops})
                body = json.dumps({"choices": [{"message": {"content": content}}]}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        with ThreadingHTTPServer(("127.0.0.1", model_port), Model) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                generated = api("executeagentdesignstep", **user_patch, goal="Metallic bass")
                assert len(calls) == 2 and "1.2" in json.dumps(calls[1])
                assert generated["attempts"][0]["diagnostics"]
                assert generated["result"]["status"] == "applied"
                assert current() == generated["result"]["revisionId"] != after
                with ThreadPoolExecutor(max_workers=1) as pool:
                    pending = pool.submit(api, "executeagentdesignstep", **user_patch, goal="Slow edit")
                    try:
                        assert waiting_for_edit.wait(12), "model did not receive request"
                        manual = run([{"op": "setWtPos", "osc": "A", "value": 0.7}])
                    finally:
                        edit_finished.set()
                    conflict = pending.result(timeout=15)
                assert conflict["result"]["status"] == "revisionConflict"
                assert current() == manual["result"]["revisionId"]
            finally:
                server.shutdown()
        replay = api("replayagentsession", userToken=token, sessionId=generated["sessionId"])
        assert [a["operations"] for a in replay["attempts"]] == [a["operations"] for a in generated["attempts"]]
        assert replay["attempts"][1]["graph"] == generated["result"]["graph"]
        assert current() == manual["result"]["revisionId"]
        offline = api("executeagentdesignstep", **user_patch, goal="Repair without network", operations=invalid)
        assert offline["result"]["status"] == "providerUnavailable"
        assert api("replayagentsession", userToken=token, sessionId=offline["sessionId"])["attempts"][0]["diagnostics"] == errors
        print("PASS: one model correction, concurrent edit conflict, historical graph, diagnostics after provider failure")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8080")
    parser.add_argument("--model-port", type=int)
    args = parser.parse_args()
    check(args.url, args.model_port)
