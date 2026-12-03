import SwiftUI

/// Animated circular wave ring — direct port of WaveBar.tsx.
/// Draws layered sine-wave rings that react to voice FFT data.
struct OrbView: View {
    let phase: IrisPhase
    var frequencyData: [Float]?
    var size: CGFloat = 240

    @State private var time: Double = 0
    @State private var currentAmplitude: Double = 2
    @State private var currentColor: (r: Double, g: Double, b: Double) = (1, 1, 1)

    // Layer config matching WaveBar.tsx PHASES
    private struct LayerConfig {
        let amplitudeScale: Double
        let frequencies: [Double]
        let amplitudes: [Double]
        let alpha: Double
        let lineWidth: Double
        let smoothing: Double
        let phaseOffset: Double
    }

    private var layers: [LayerConfig] {
        switch phase {
        case .idle:
            return [
                LayerConfig(amplitudeScale: 0.3, frequencies: [3,7,13], amplitudes: [0.5,0.3,0.2], alpha: 0.05, lineWidth: 0.8, smoothing: 0.6, phaseOffset: 0),
                LayerConfig(amplitudeScale: 0.5, frequencies: [4,9,14], amplitudes: [0.45,0.35,0.2], alpha: 0.1, lineWidth: 1, smoothing: 0.75, phaseOffset: 1.8),
                LayerConfig(amplitudeScale: 0.75, frequencies: [3,6,11,17], amplitudes: [0.35,0.3,0.2,0.15], alpha: 0.18, lineWidth: 1.4, smoothing: 0.9, phaseOffset: 3.2),
                LayerConfig(amplitudeScale: 1.0, frequencies: [2,5,9,15,21], amplitudes: [0.25,0.25,0.2,0.17,0.13], alpha: 0.6, lineWidth: 1.8, smoothing: 1.0, phaseOffset: 0),
            ]
        case .listening:
            return [
                LayerConfig(amplitudeScale: 0.3, frequencies: [2,4,6], amplitudes: [0.5,0.35,0.15], alpha: 0.08, lineWidth: 0.8, smoothing: 0.6, phaseOffset: 0),
                LayerConfig(amplitudeScale: 0.5, frequencies: [2,5,8], amplitudes: [0.45,0.35,0.2], alpha: 0.15, lineWidth: 1, smoothing: 0.75, phaseOffset: 1.5),
                LayerConfig(amplitudeScale: 0.75, frequencies: [2,4,7], amplitudes: [0.4,0.35,0.25], alpha: 0.25, lineWidth: 1.4, smoothing: 0.85, phaseOffset: 2.8),
                LayerConfig(amplitudeScale: 1.0, frequencies: [2,3,5,8], amplitudes: [0.35,0.3,0.2,0.15], alpha: 0.75, lineWidth: 2, smoothing: 1.0, phaseOffset: 0),
            ]
        case .thinking:
            return [
                LayerConfig(amplitudeScale: 0.3, frequencies: [4,9,14], amplitudes: [0.45,0.35,0.2], alpha: 0.05, lineWidth: 0.8, smoothing: 0.7, phaseOffset: 0),
                LayerConfig(amplitudeScale: 0.55, frequencies: [5,11,17], amplitudes: [0.4,0.35,0.25], alpha: 0.1, lineWidth: 1, smoothing: 0.8, phaseOffset: 1.5),
                LayerConfig(amplitudeScale: 0.8, frequencies: [3,8,14], amplitudes: [0.4,0.35,0.25], alpha: 0.18, lineWidth: 1.3, smoothing: 0.9, phaseOffset: 3),
                LayerConfig(amplitudeScale: 1.0, frequencies: [3,7,12,18], amplitudes: [0.3,0.3,0.25,0.15], alpha: 0.65, lineWidth: 1.6, smoothing: 1.0, phaseOffset: 0),
            ]
        case .speaking:
            return [
                LayerConfig(amplitudeScale: 0.25, frequencies: [3,8,15], amplitudes: [0.4,0.35,0.25], alpha: 0.07, lineWidth: 0.8, smoothing: 0.7, phaseOffset: 0),
                LayerConfig(amplitudeScale: 0.5, frequencies: [4,10,16], amplitudes: [0.4,0.35,0.25], alpha: 0.13, lineWidth: 1, smoothing: 0.8, phaseOffset: 1.2),
                LayerConfig(amplitudeScale: 0.75, frequencies: [3,7,13,19], amplitudes: [0.3,0.3,0.25,0.15], alpha: 0.22, lineWidth: 1.4, smoothing: 0.9, phaseOffset: 2.5),
                LayerConfig(amplitudeScale: 1.0, frequencies: [2,5,11,17,23], amplitudes: [0.22,0.22,0.22,0.18,0.16], alpha: 0.8, lineWidth: 2, smoothing: 1.0, phaseOffset: 0),
            ]
        }
    }

    private var targetAmplitude: Double {
        switch phase {
        case .idle:      return 2
        case .listening: return 10 + sin(time * 0.7) * 4 + sin(time * 1.3) * 2
        case .thinking:  return 8 + sin(time * 4.5) * 4 + sin(time * 7) * 2
        case .speaking:  return 16 + sin(time * 2.1) * 6 + sin(time * 3.9) * 3 + sin(time * 6.3) * 2
        }
    }

    private var speed: Double {
        switch phase {
        case .idle: return 0.4
        case .listening: return 0.8
        case .thinking: return 3.5
        case .speaking: return 2.2
        }
    }

    private var easeRate: Double { 0.06 }

    var body: some View {
        TimelineView(.animation) { timeline in
            Canvas { context, canvasSize in
                let cx = canvasSize.width / 2
                let cy = canvasSize.height / 2
                let radius = min(cx, cy) * 0.75

                for layer in layers {
                    drawRing(
                        context: &context,
                        cx: cx, cy: cy,
                        radius: radius,
                        layer: layer,
                        time: time,
                        amplitude: currentAmplitude,
                        color: currentColor,
                        frequencyData: frequencyData
                    )
                }
            }
            .onChange(of: timeline.date) { _, _ in
                let dt = 1.0 / 60.0
                time += dt * speed

                // Ease amplitude
                let target = targetAmplitude
                currentAmplitude += (target - currentAmplitude) * easeRate

                // Ease color
                let targetColor = Theme.phaseRGB(phase)
                currentColor.r += (targetColor.r - currentColor.r) * 0.04
                currentColor.g += (targetColor.g - currentColor.g) * 0.04
                currentColor.b += (targetColor.b - currentColor.b) * 0.04
            }
        }
        .frame(width: size, height: size)
    }

    private func drawRing(
        context: inout GraphicsContext,
        cx: Double, cy: Double, radius: Double,
        layer: LayerConfig,
        time: Double, amplitude: Double,
        color: (r: Double, g: Double, b: Double),
        frequencyData: [Float]?
    ) {
        let points = 512
        var path = Path()

        for i in 0...points {
            let angle = (Double(i) / Double(points)) * 2 * .pi

            // Sum harmonics
            var displacement: Double = 0
            for (fi, freq) in layer.frequencies.enumerated() {
                let amp = fi < layer.amplitudes.count ? layer.amplitudes[fi] : 0.1
                displacement += sin(angle * freq + time + layer.phaseOffset) * amp
            }
            displacement *= amplitude * layer.amplitudeScale

            // Blend FFT data if available
            if let fft = frequencyData, !fft.isEmpty {
                let bin = Int(Double(i) / Double(points) * Double(min(fft.count, 128)))
                let fftVal = bin < fft.count ? Double(fft[bin]) : 0
                displacement += fftVal * amplitude * layer.amplitudeScale * 0.5
            }

            let r = radius + displacement
            let x = cx + cos(angle) * r
            let y = cy + sin(angle) * r

            if i == 0 {
                path.move(to: CGPoint(x: x, y: y))
            } else {
                path.addLine(to: CGPoint(x: x, y: y))
            }
        }
        path.closeSubpath()

        let strokeColor = Color(
            red: color.r,
            green: color.g,
            blue: color.b,
            opacity: layer.alpha
        )

        context.stroke(path, with: .color(strokeColor), lineWidth: layer.lineWidth)
    }
}

#Preview {
    ZStack {
        Color.black.ignoresSafeArea()
        OrbView(phase: .idle)
    }
}
