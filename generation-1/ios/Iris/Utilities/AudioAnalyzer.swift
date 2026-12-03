import Accelerate
import AVFoundation

/// Extracts 128-bin frequency data from audio buffers using vDSP FFT.
/// Matches the web SpeechRecognizer's 128-bin frequency output.
final class AudioAnalyzer: @unchecked Sendable {
    private let fftSize: Int = 256
    private let binCount: Int = 128  // fftSize / 2

    private var fftSetup: vDSP_DFT_Setup?
    private var window: [Float]
    private var realBuffer: [Float]
    private var imagBuffer: [Float]

    init() {
        self.window = [Float](repeating: 0, count: fftSize)
        self.realBuffer = [Float](repeating: 0, count: fftSize)
        self.imagBuffer = [Float](repeating: 0, count: fftSize)

        vDSP_hann_window(&window, vDSP_Length(fftSize), Int32(vDSP_HALF_WINDOW))
        fftSetup = vDSP_DFT_zop_CreateSetup(nil, vDSP_Length(fftSize), .FORWARD)
    }

    deinit {
        if let setup = fftSetup {
            vDSP_DFT_DestroySetup(setup)
        }
    }

    /// Process an audio buffer and return normalized frequency magnitudes (0.0 - 1.0).
    func analyze(buffer: AVAudioPCMBuffer) -> [Float] {
        guard let channelData = buffer.floatChannelData?[0] else {
            return [Float](repeating: 0, count: binCount)
        }

        let frameCount = Int(buffer.frameLength)
        let samplesToProcess = min(frameCount, fftSize)

        // Copy and window the samples
        var windowed = [Float](repeating: 0, count: fftSize)
        for i in 0..<samplesToProcess {
            windowed[i] = channelData[i] * window[i]
        }

        // Perform DFT
        guard let setup = fftSetup else {
            return [Float](repeating: 0, count: binCount)
        }

        var realIn = windowed
        var imagIn = [Float](repeating: 0, count: fftSize)
        var realOut = [Float](repeating: 0, count: fftSize)
        var imagOut = [Float](repeating: 0, count: fftSize)

        vDSP_DFT_Execute(setup, &realIn, &imagIn, &realOut, &imagOut)

        // Compute magnitudes for first half (128 bins)
        var magnitudes = [Float](repeating: 0, count: binCount)
        for i in 0..<binCount {
            magnitudes[i] = sqrt(realOut[i] * realOut[i] + imagOut[i] * imagOut[i])
        }

        // Normalize to 0-1 range
        var maxMag: Float = 0
        vDSP_maxv(magnitudes, 1, &maxMag, vDSP_Length(binCount))

        if maxMag > 0 {
            var scale = 1.0 / maxMag
            vDSP_vsmul(magnitudes, 1, &scale, &magnitudes, 1, vDSP_Length(binCount))
        }

        return magnitudes
    }

    /// Compute RMS volume level (0.0 - 1.0) from an audio buffer.
    func rmsLevel(buffer: AVAudioPCMBuffer) -> Float {
        guard let channelData = buffer.floatChannelData?[0] else { return 0 }
        let frameCount = Int(buffer.frameLength)
        guard frameCount > 0 else { return 0 }

        var rms: Float = 0
        vDSP_rmsqv(channelData, 1, &rms, vDSP_Length(frameCount))

        // Scale to roughly 0-1 range (typical speech RMS is 0.01-0.3)
        return min(rms * 5.0, 1.0)
    }
}
