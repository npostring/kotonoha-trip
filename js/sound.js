/**
 * Web Audio API sound engine (pentatonic chime synthesis).
 */

const SCALE = [293.66, 329.63, 369.99, 440.00, 493.88, 587.33, 659.25, 739.99, 880.00];

export function createSoundEngine() {
    let audioCtx = null;
    let enabled = true;

    function ensureContext() {
        if (!enabled) return null;
        if (!audioCtx) {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!AudioContextClass) return null;
            audioCtx = new AudioContextClass();
        }
        if (audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
        }
        return audioCtx;
    }

    function playDive(depthIndex = 0) {
        const ac = ensureContext();
        if (!ac) return;
        const now = ac.currentTime;
        const baseIdx = depthIndex % (SCALE.length - 2);
        const freqs = [SCALE[baseIdx], SCALE[baseIdx + 2]];

        freqs.forEach((freq, i) => {
            const osc = ac.createOscillator();
            const gain = ac.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + i * 0.065);
            osc.frequency.exponentialRampToValueAtTime(freq * 1.006, now + i * 0.065 + 1.1);

            gain.gain.setValueAtTime(0.0001, now + i * 0.065);
            gain.gain.linearRampToValueAtTime(0.17 / (i + 1), now + i * 0.065 + 0.035);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.065 + 1.35);

            osc.connect(gain);
            gain.connect(ac.destination);
            osc.start(now + i * 0.065);
            osc.stop(now + i * 0.065 + 1.4);
        });
    }

    function playHover() {
        // Hover is not a user gesture: never create or resume the context here (avoids autoplay warnings)
        if (!enabled || !audioCtx || audioCtx.state !== 'running') return;
        const ac = audioCtx;
        const now = ac.currentTime;
        const freq = SCALE[Math.floor(Math.random() * SCALE.length)] * 2;
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.045, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);

        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(now);
        osc.stop(now + 0.27);
    }

    return {
        playDive,
        playHover,
        isEnabled: () => enabled,
        setEnabled: (v) => { enabled = Boolean(v); }
    };
}
