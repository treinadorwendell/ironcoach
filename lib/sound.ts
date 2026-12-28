// Web Audio API Sound Synthesizer for Gym Countdown & Touch Feedback
// 100% Offline with zero external asset dependencies

class SoundEffects {
  private ctx: AudioContext | null = null;

  private getAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  // Play short crisp countdown beep for the last 5 seconds (5, 4, 3, 2, 1)
  public playCountdownBeep(secondNumber?: number) {
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      // Slightly higher pitch on 1 for clear acoustic urgency (A5 for 5-2, B5 for 1)
      const freq = secondNumber === 1 ? 987.77 : 880;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    } catch {
      // Audio context may require first user interaction
    }
  }

  // Play double beep when countdown hits zero
  public playRestCompleteBeep() {
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;

      // First beep (880Hz - A5)
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(880, now);
      gain1.gain.setValueAtTime(0.25, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.2);

      // Second higher chime (1174Hz - D6)
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(1174.66, now + 0.22);
      gain2.gain.setValueAtTime(0.35, now + 0.22);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now + 0.22);
      osc2.stop(now + 0.68);
    } catch (err) {
      console.warn('Audio playback not permitted yet:', err);
    }
  }

  // Soft click / tactile beep for set completion
  public playSetCompletedSound() {
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now); // D5
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.12); // Up to A5
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    } catch {
      // Audio context may require first user interaction
    }
  }

  // Quick tick sound for timer tick / button touch
  public playTickSound() {
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    } catch {}
  }

  // Unlock AudioContext during a user gesture (required by iOS Safari / Chrome)
  public unlock() {
    try {
      this.getAudioContext();
    } catch {
      // Ignore if AudioContext is unavailable
    }
  }

  // Distinct acoustic cues for aerobic execution phase transitions
  public playPhaseCue(cue: 'work' | 'rest' | 'transition' | 'complete') {
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      const scheduleTone = (
        freq: number,
        startOffset: number,
        duration: number,
        volume: number,
        type: OscillatorType = 'sine'
      ) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(volume, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration + 0.02);
      };

      if (cue === 'work') {
        // Energetic ascending double beep for HIIT / hard effort start
        scheduleTone(783.99, 0, 0.14, 0.28, 'triangle'); // G5
        scheduleTone(1046.5, 0.16, 0.26, 0.34, 'triangle'); // C6
      } else if (cue === 'rest') {
        // Calm descending tone for recovery / pause start
        scheduleTone(659.25, 0, 0.18, 0.2, 'sine'); // E5
        scheduleTone(493.88, 0.18, 0.28, 0.16, 'sine'); // B4
      } else if (cue === 'transition') {
        // Clean neutral chime for warmup / continuous / fartlek block change
        scheduleTone(698.46, 0, 0.18, 0.22, 'sine'); // F5
        scheduleTone(880, 0.14, 0.24, 0.2, 'sine'); // A5
      } else {
        // Celebratory 3-note ascending arpeggio on full session completion
        scheduleTone(523.25, 0, 0.18, 0.26, 'triangle'); // C5
        scheduleTone(659.25, 0.16, 0.18, 0.28, 'triangle'); // E5
        scheduleTone(1046.5, 0.32, 0.45, 0.34, 'triangle'); // C6
      }
    } catch {
      // Ignore audio errors on restricted devices
    }
  }
}

export const sounds = new SoundEffects();
