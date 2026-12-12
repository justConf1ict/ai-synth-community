package services.synth.objects.formula

/** A formula produces one amplitude for a phase x and a wavetable position w. */
enum WaveExpr:
  case Const(value: Double)
  case Phase
  case FramePosition
  case Add(left: WaveExpr, right: WaveExpr)
  case Subtract(left: WaveExpr, right: WaveExpr)
  case Multiply(left: WaveExpr, right: WaveExpr)
  case Divide(left: WaveExpr, right: WaveExpr)
  case Negate(argument: WaveExpr)
  case Sin(argument: WaveExpr)
  case Cos(argument: WaveExpr)
