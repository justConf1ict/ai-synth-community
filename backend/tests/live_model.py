"""Verify one real model correction through a running, provider-configured backend."""

import argparse
import secrets
import uuid

from http_acceptance import post


def check_live(url):
    account = {"username": "live_" + uuid.uuid4().hex[:12], "password": secrets.token_urlsafe(20)}
    auth = post(url, "registeruser", account)
    owner = {"userToken": auth["userToken"]}
    base = post(url, "createpatch", {**owner, "name": "Live FM Bass"})
    context = {**owner, "patchId": base["patchId"]}
    attempt = post(url, "executeagentdesignstep", {
        **context,
        "goal": "做一个有金属感的 Bass。用振荡器 B 调制 A 的相位，LFO 缓慢扫动低通截止频率，并修正波表位置。",
        "operations": [{"op": "setWtPos", "osc": "A", "value": 1.2}],
    })
    result = attempt["result"]
    if result["status"] != "applied":
        replay = post(url, "replayagentsession", {**owner, "sessionId": attempt["sessionId"]})
        assert replay["attempts"][0]["diagnostics"] == attempt["attempts"][0]["diagnostics"]
        assert post(url, "getpatchdetail", context)["revisionId"] == base["revisionId"]
        raise RuntimeError(f"Live model step: {result['status']}; "
                           f"{result.get('message', result.get('diagnostics', []))}")
    assert [a["source"] for a in attempt["attempts"]] == ["submitted", "model"]
    assert attempt["attempts"][0]["diagnostics"][0]["code"] == "InvalidField"
    edges = {(r["source"], r["target"]) for r in result["graph"]["routes"] if r["depth"] != 0}
    assert ("oscB", "phaseFmA") in edges, ("missing phase FM", edges)
    assert any((f"lfo{lfo['slot']}", "cutoff") in edges for lfo in result["graph"]["lfos"]), ("missing LFO sweep", edges)
    assert result["revisionId"] != base["revisionId"]
    replay = post(url, "replayagentsession", {**owner, "sessionId": attempt["sessionId"]})
    assert replay["historical"] and replay["attempts"][-1]["graph"] == result["graph"]
    assert post(url, "getpatchdetail", context)["revisionId"] == result["revisionId"]
    print(f"PASS: live model corrected the batch; graph contains B-to-A FM and an LFO cutoff sweep. "
          f"Reproduced session {attempt['sessionId']} at revision {result['revisionId']}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8080")
    check_live(parser.parse_args().url)
