"""
gen-music.py — Tổng hợp nhạc nền gốc cho ABANDONN (không dùng sample, không bản quyền).

Ba bản, mỗi bản lặp liền mạch (seamless loop):
  theme    menu / true ending / intermission — D thứ, man mác nhưng có hy vọng
  mars     căn cứ, bàn liên lạc, truyện     — A thứ, thưa, có gió cát
  tension  lắp tàu, bay, đàm phán, Phase 2  — C thứ, 96 BPM, ostinato + nhịp tim

Kỹ thuật lặp liền: nốt ngân qua điểm cuối được gập (fold) về đầu bản,
reverb và delay làm bằng tích chập vòng (circular) nên đuôi vang cũng
quấn về đầu. Lớp nền liên tục (drone, gió) tạo bằng phổ tuần hoàn.

Chạy:  python scripts/gen-music.py
Cần:   numpy, scipy, ffmpeg trên PATH.
Ra:    src/assets/audio/music/{theme,mars,tension}.{ogg,mp3}
"""
import os, subprocess, wave
import numpy as np

SR = 44100
RNG = np.random.default_rng(20261205)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'src', 'assets', 'audio', 'music')
TAIL = 12.0  # giây đệm cho nốt ngân qua điểm lặp


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def pan_gains(p):
    a = (p + 1) * np.pi / 4
    return np.cos(a), np.sin(a)


class Track:
    def __init__(self, length_s):
        self.L = int(round(length_s * SR))
        self.n = self.L + int(TAIL * SR)
        self.dry = np.zeros((2, self.n))
        self.wet_send = np.zeros((2, self.n))

    def add(self, sig, start_s, pan=0.0, gain=1.0, send=0.5):
        i0 = int(round(start_s * SR)) % self.L
        i1 = min(self.n, i0 + len(sig))
        s = sig[: i1 - i0] * gain
        gl, gr = pan_gains(pan)
        self.dry[0, i0:i1] += s * gl * (1 - send * 0.5)
        self.dry[1, i0:i1] += s * gr * (1 - send * 0.5)
        self.wet_send[0, i0:i1] += s * gl * send
        self.wet_send[1, i0:i1] += s * gr * send

    def fold(self, x):
        y = x[:, : self.L].copy()
        rest = x[:, self.L:]
        y[:, : rest.shape[1]] += rest
        return y


# ---------- nhạc cụ ----------

def env_ar(n, a, r, sustain_n):
    e = np.ones(n)
    na, nr = int(a * SR), int(r * SR)
    na = max(1, min(na, n))
    e[:na] = np.sin(np.linspace(0, np.pi / 2, na)) ** 2
    rs = min(sustain_n, n)
    if rs < n:
        k = n - rs
        e[rs:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2 if nr else 0
    return e


def pad_note(midi, dur, bright=900.0, attack=2.5, release=3.5, detune=8.0, harmonics=12):
    """Pad kiểu đàn dây tổng hợp: cộng sóng răng cưa, lọc thông thấp
    mềm theo từng hoạ âm, cutoff dao động rất chậm."""
    n = int((dur + release) * SR)
    t = np.arange(n) / SR
    f0 = hz(midi)
    lfo = 1 + 0.35 * np.sin(2 * np.pi * 0.07 * t + RNG.uniform(0, 6.28))
    fc = bright * lfo
    out = np.zeros(n)
    for c in (-detune, 0.0, detune):
        f = f0 * 2 ** (c / 1200)
        vib = 1 + 0.0015 * np.sin(2 * np.pi * RNG.uniform(4.5, 5.5) * t)
        ph = 2 * np.pi * np.cumsum(f * vib) / SR
        for k in range(1, harmonics + 1):
            if f * k > 9000:
                break
            w = (1.0 / k) / (1 + (f * k / fc) ** 4)
            out += w * np.sin(k * ph + RNG.uniform(0, 6.28))
    out *= env_ar(n, attack, release, int(dur * SR)) / 3.0
    return out


def bell(midi, ratio=3.5, index=2.5, decay=3.5, dur=6.0):
    """Chuông FM mềm (kiểu celesta / vibraphone)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = hz(midi)
    idx = index * np.exp(-t / 0.6)
    mod = idx * np.sin(2 * np.pi * f * ratio * t)
    car = np.sin(2 * np.pi * f * t + mod)
    car += 0.25 * np.sin(2 * np.pi * f * 2.0 * t) * np.exp(-t / 0.8)
    e = np.exp(-t / decay) * np.minimum(1, t / 0.004)
    return car * e


def epiano(midi, dur=4.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = hz(midi)
    idx = 1.4 * np.exp(-t / 0.35)
    s = np.sin(2 * np.pi * f * t + idx * np.sin(2 * np.pi * f * t))
    s += 0.3 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.5)
    return s * np.exp(-t / 1.8) * np.minimum(1, t / 0.006)


def pluck(midi, length=0.42, cutoff_hi=2600.0, cutoff_lo=260.0):
    n = int(length * SR)
    t = np.arange(n) / SR
    f = hz(midi)
    fc = cutoff_lo + (cutoff_hi - cutoff_lo) * np.exp(-t / 0.07)
    s = np.zeros(n)
    for k in range(1, 18):
        if f * k > 8000:
            break
        s += (1 / k) / (1 + (f * k / fc) ** 3) * np.sin(2 * np.pi * f * k * t)
    return s * np.exp(-t / 0.16) * np.minimum(1, t / 0.002)


def heartbeat():
    n = int(0.5 * SR)
    t = np.arange(n) / SR
    f = 38 + 34 * np.exp(-t / 0.04)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.13)
    return s * np.minimum(1, t / 0.003)


def sub(midi, dur, attack=3.0, release=4.0):
    n = int((dur + release) * SR)
    t = np.arange(n) / SR
    f = hz(midi)
    s = np.sin(2 * np.pi * f * t) + 0.15 * np.sin(4 * np.pi * f * t)
    return s * env_ar(n, attack, release, int(dur * SR))


# ---------- lớp nền tuần hoàn ----------

def periodic_noise(L, lo, hi, tilt=1.0):
    spec = np.zeros(L // 2 + 1, complex)
    freqs = np.fft.rfftfreq(L, 1 / SR)
    band = (freqs > lo) & (freqs < hi)
    mag = np.zeros_like(freqs)
    mag[band] = 1 / np.maximum(freqs[band], 1) ** (tilt / 2)
    # bờ dốc mềm
    mag *= 1 / (1 + (freqs / hi) ** 6)
    spec = mag * np.exp(1j * RNG.uniform(0, 2 * np.pi, len(freqs)))
    x = np.fft.irfft(spec, L)
    return x / (np.abs(x).max() + 1e-9)


def periodic_lfo(L, cycles_list, amps):
    t = np.arange(L) / L
    y = np.zeros(L)
    for c, a in zip(cycles_list, amps):
        y += a * np.sin(2 * np.pi * c * t + RNG.uniform(0, 6.28))
    return y


def periodic_drone(L, midi, amp=1.0):
    f = hz(midi)
    cyc = round(f * L / SR)
    t = np.arange(L) / L
    return amp * (np.sin(2 * np.pi * cyc * t) + 0.2 * np.sin(2 * np.pi * 2 * cyc * t))


# ---------- vang ----------

def make_ir(seconds=4.5, predelay=0.03, damp=0.6):
    n = int(seconds * SR)
    t = np.arange(n) / SR
    irs = []
    for _ in range(2):
        noise = RNG.standard_normal(n)
        # tối dần theo thời gian: cộng dồn nhẹ (lọc thông thấp đơn giản) cho phần đuôi
        dec = np.exp(-t * 6.9 / seconds)
        ir = noise * dec
        # làm mềm cao tần
        k = int(SR * 0.0004)
        ir = np.convolve(ir, np.ones(k) / k, mode='same') * damp + ir * (1 - damp)
        pd = int(predelay * SR)
        ir = np.concatenate([np.zeros(pd), ir])
        irs.append(ir / np.sqrt(np.sum(ir ** 2)))
    return irs


def circ_conv(x, ir, L):
    X = np.fft.rfft(x, L)
    h = np.zeros(L)
    m = min(L, len(ir))
    h[:m] = ir[:m]
    return np.fft.irfft(X * np.fft.rfft(h), L)


def circ_delay(x, seconds, fb=0.45, taps=5, lp=True):
    out = x.copy()
    d = int(seconds * SR)
    cur = x.copy()
    for i in range(taps):
        cur = np.roll(cur, d, axis=-1) * fb
        if lp:
            cur = 0.6 * cur + 0.4 * np.roll(cur, 1, axis=-1)
        out += cur * (1 if i % 2 == 0 else 0.9)
    return out


def highpass_fft(x, fc=32.0):
    L = x.shape[-1]
    X = np.fft.rfft(x, axis=-1)
    f = np.fft.rfftfreq(L, 1 / SR)
    X *= (f / fc) ** 4 / (1 + (f / fc) ** 4)
    return np.fft.irfft(X, L, axis=-1)


def master(tr, extra=None, reverb_s=4.5, wet=0.55, target_rms_db=-19.0):
    dry = tr.fold(tr.dry)
    send = tr.fold(tr.wet_send)
    irs = make_ir(reverb_s)
    wetsig = np.stack([circ_conv(send[i], irs[i], tr.L) for i in range(2)])
    mix = dry + wetsig * wet
    if extra is not None:
        mix += extra
    mix = highpass_fft(mix)
    rms = np.sqrt(np.mean(mix ** 2))
    mix *= 10 ** (target_rms_db / 20) / (rms + 1e-12)
    # giới hạn đỉnh mềm
    peak = 0.89
    mix = np.tanh(mix / peak) * peak
    return mix


def write_outputs(name, stereo):
    os.makedirs(OUT, exist_ok=True)
    wav = os.path.join(OUT, f'_{name}.wav')
    pcm = (np.clip(stereo.T, -1, 1) * 32767).astype('<i2')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    ogg = os.path.join(OUT, f'{name}.ogg')
    mp3 = os.path.join(OUT, f'{name}.mp3')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav,
                    '-c:a', 'libopus', '-b:a', '80k', ogg], check=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav,
                    '-c:a', 'libmp3lame', '-b:a', '112k', mp3], check=True)
    os.remove(wav)
    for p in (ogg, mp3):
        print(f'  {os.path.relpath(p, ROOT)}  {os.path.getsize(p)/1024:.0f} KB')


# =============== THEME — D thứ ===============
def build_theme():
    CH = 8.0
    # i  VI  III  VII | i  VI  iv  V(sus→) | VI  III  VII  V
    prog = [
        [50, 57, 62, 65], [46, 53, 58, 62], [45, 53, 57, 60], [48, 55, 60, 64],
        [50, 57, 62, 65], [46, 53, 58, 62], [43, 50, 55, 58], [45, 52, 57, 62],
        [46, 53, 58, 62], [45, 53, 57, 60], [48, 55, 60, 64], [45, 52, 57, 61],
    ]
    bass = [38, 34, 41, 36, 38, 34, 31, 33, 34, 41, 36, 33]
    tr = Track(CH * len(prog))
    for i, (ch, b) in enumerate(zip(prog, bass)):
        t0 = i * CH
        for j, m in enumerate(ch):
            tr.add(pad_note(m, CH, bright=1100 if i >= 8 else 850), t0,
                   pan=(-0.5 + j / 3), gain=0.18, send=0.6)
        tr.add(sub(b, CH, attack=1.5, release=3.0), t0, gain=0.28, send=0.1)
    # giai điệu chuông — motif 4 hợp âm, lặp với biến tấu
    motif = [(0.0, 69), (1.5, 67), (3.0, 65), (4.5, 62),
             (8.0, 70), (9.5, 69), (11.0, 65),
             (16.0, 72), (17.0, 69), (18.5, 67), (20.0, 64),
             (24.0, 67), (26.0, 69), (28.0, 72)]
    var2 = [(0.0, 74), (1.5, 72), (3.0, 69), (5.0, 65),
            (8.0, 70), (10.0, 74), (11.5, 72),
            (16.0, 67), (17.5, 65), (19.0, 62),
            (24.0, 64), (25.5, 67), (27.0, 69), (29.0, 73)]
    bells = np.zeros(tr.n)
    for base, mot in ((0.0, motif), (32.0, var2), (64.0, motif)):
        for t, m in mot:
            v = 0.9 + 0.2 * RNG.random()
            s = epiano(m, 4.0) * 0.55 + bell(m + 12, ratio=3.5, index=1.2, decay=2.0, dur=4.0) * 0.12
            i0 = int((base + t) * SR) % tr.L
            seg = s[: tr.n - i0]
            bells[i0:i0 + len(seg)] += seg * v
    b2 = np.stack([bells, bells])
    b2 = tr.fold(b2)
    b2 = circ_delay(b2, 0.75, fb=0.32, taps=4)
    b2[0] = np.roll(b2[0], int(0.011 * SR))
    tr2 = Track(tr.L / SR)
    mix = master(tr, extra=None, reverb_s=5.0, wet=0.6)
    # chuông qua reverb riêng, nhỏ hơn pad
    irs = make_ir(3.5)
    bw = np.stack([circ_conv(b2[i], irs[i], tr.L) for i in range(2)])
    bells_mix = (b2 * 0.6 + bw * 0.5)
    bells_mix *= 10 ** (-23 / 20) / (np.sqrt(np.mean(bells_mix ** 2)) + 1e-12)
    out = mix + bells_mix
    out *= 10 ** (-19 / 20) / np.sqrt(np.mean(out ** 2))
    return np.tanh(out / 0.89) * 0.89


# =============== MARS — A thứ, thưa, có gió ===============
def build_mars():
    CH = 15.0
    prog = [
        [45, 52, 59, 60, 64], [41, 48, 55, 57, 64], [43, 50, 55, 59, 62], [40, 47, 55, 59, 62],
        [45, 52, 59, 60, 64], [41, 48, 53, 57, 60], [38, 45, 53, 57, 60], [40, 47, 52, 56, 59],
    ]
    tr = Track(CH * len(prog))
    for i, ch in enumerate(prog):
        t0 = i * CH
        for j, m in enumerate(ch):
            tr.add(pad_note(m, CH, bright=650, attack=4.0, release=5.0, detune=10),
                   t0 + j * 0.35, pan=(-0.7 + 1.4 * j / 4), gain=0.14, send=0.7)
    # chuông thưa, ngũ cung A thứ, quãng cao, có echo dài
    scale = [69, 72, 74, 76, 79, 81, 84]
    t = 3.0
    while t < tr.L / SR - 2:
        m = int(RNG.choice(scale))
        tr.add(bell(m, ratio=3.5, index=2.0, decay=4.0, dur=7.0), t,
               pan=float(RNG.uniform(-0.8, 0.8)), gain=0.07 * RNG.uniform(0.7, 1.0), send=0.85)
        if RNG.random() < 0.35:
            tr.add(bell(m + (7 if m < 80 else -5), ratio=3.5, index=1.5, decay=3.0, dur=6.0),
                   t + 0.42, pan=float(RNG.uniform(-0.8, 0.8)), gain=0.045, send=0.9)
        t += float(RNG.uniform(4.0, 9.0))
    L = tr.L
    # gió cát: nhiễu tuần hoàn, biên độ lượn chậm
    wind = np.stack([periodic_noise(L, 120, 1400, tilt=1.6) for _ in range(2)])
    gust = 0.55 + 0.45 * periodic_lfo(L, [3, 5, 11], [0.6, 0.3, 0.15])
    wind *= np.clip(gust, 0.1, 1.2)
    whistle = np.stack([periodic_noise(L, 1500, 2600, tilt=0.5) for _ in range(2)])
    whistle *= np.clip(periodic_lfo(L, [4, 9], [0.7, 0.3]), 0, 1) ** 2
    drone = periodic_drone(L, 33, 1.0) * (0.75 + 0.25 * periodic_lfo(L, [2], [1]))
    bed = wind * 0.05 + whistle * 0.012 + np.stack([drone, drone]) * 0.06
    return master(tr, extra=bed, reverb_s=6.0, wet=0.7, target_rms_db=-20.0)


# =============== TENSION — C thứ, 96 BPM ===============
def build_tension():
    BPM = 96
    beat = 60 / BPM
    bar = 4 * beat
    slot = 2 * bar  # 5 giây
    prog = [
        (36, [48, 55, 60, 63]), (32, [48, 56, 60, 63]), (29, [48, 53, 56, 60]), (31, [47, 50, 55, 62]),
        (36, [48, 55, 60, 63]), (32, [48, 56, 60, 63]), (34, [46, 53, 58, 62]), (31, [47, 50, 55, 59]),
        (32, [48, 56, 60, 63]), (29, [48, 53, 56, 60]), (27, [46, 51, 55, 58]), (31, [47, 50, 55, 61]),
    ]
    tr = Track(slot * len(prog))
    for i, (root, ch) in enumerate(prog):
        t0 = i * slot
        intensity = [0.55, 0.7, 0.85, 1.0, 0.7, 0.85, 1.0, 1.0, 0.8, 0.9, 1.0, 1.0][i]
        for j, m in enumerate(ch):
            tr.add(pad_note(m, slot, bright=500 + 500 * intensity, attack=1.2, release=2.5, detune=12),
                   t0, pan=(-0.6 + 1.2 * j / 3), gain=0.11, send=0.55)
        tr.add(sub(root + 12, slot, attack=0.4, release=1.5), t0, gain=0.22, send=0.05)
        # ostinato móc nốt 1/8: gốc, gốc+12, quãng 5, gốc+12 ...
        pat = [0, 12, 7, 12, 0, 12, 7, 15]
        for k in range(16):
            m = root + 24 + pat[k % 8]
            acc = 1.0 if k % 4 == 0 else 0.72
            tr.add(pluck(m, cutoff_hi=900 + 2200 * intensity), t0 + k * beat / 2,
                   pan=0.25 if k % 2 else -0.25, gain=0.16 * acc, send=0.25)
        # nhịp tim từ khối thứ 2
        if i >= 1:
            for b in range(2):
                tb = t0 + b * bar
                tr.add(heartbeat(), tb, gain=0.55, send=0.08)
                tr.add(heartbeat(), tb + beat * 0.42, gain=0.38, send=0.08)
        # nốt dây cao kéo dài tăng độ căng ở nửa sau
        if i in (3, 7, 10, 11):
            tr.add(pad_note(ch[-1] + 12, slot, bright=2200, attack=3.5, release=2.0, detune=5, harmonics=6),
                   t0, pan=0.1, gain=0.06, send=0.8)
    L = tr.L
    air = np.stack([periodic_noise(L, 3000, 9000, tilt=0.3) for _ in range(2)])
    air *= 0.5 + 0.5 * periodic_lfo(L, [6, 12], [0.6, 0.4])
    return master(tr, extra=air * 0.004, reverb_s=3.5, wet=0.45, target_rms_db=-19.0)


if __name__ == '__main__':
    for name, fn in (('theme', build_theme), ('mars', build_mars), ('tension', build_tension)):
        print(f'[{name}] tổng hợp...')
        write_outputs(name, fn())
    print('Xong.')
