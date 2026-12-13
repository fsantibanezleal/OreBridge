"""CPU TranAD released-code-derived reconstruction arm (optional PyTorch)."""

from __future__ import annotations

import math

import numpy as np

try:  # PyTorch is an optional offline-training dependency, never a web dependency.
    import torch
    from torch import nn
except ImportError:  # pragma: no cover - exercised in the minimal application env
    torch = None
    nn = None


WINDOW = 10
FEED_FORWARD = 16
DROPOUT = 0.1


def train_normalization(series: list[np.ndarray]) -> tuple[np.ndarray, np.ndarray]:
    """Fit TranAD's per-channel min/max on normal training data only."""
    if not series:
        raise ValueError("normalization requires training series")
    arrays = [np.asarray(row, dtype=np.float64) for row in series]
    channels = arrays[0].shape[1] if arrays[0].ndim == 2 else 0
    if channels < 1 or any(x.ndim != 2 or x.shape[1] != channels for x in arrays):
        raise ValueError("training series must be 2-D with a common channel count")
    if any(not np.isfinite(x).all() for x in arrays):
        raise ValueError("normalization training series must be finite")
    joined = np.concatenate(arrays, axis=0)
    low, high = np.min(joined, axis=0), np.max(joined, axis=0)
    return low, np.maximum(high - low, np.finfo(np.float64).eps)


def normalize(values: np.ndarray, low: np.ndarray, span: np.ndarray) -> np.ndarray:
    """Scale by the training range without clipping unseen out-of-range values."""
    x, lo, width = np.asarray(values, float), np.asarray(low, float), np.asarray(span, float)
    if x.ndim != 2 or lo.ndim != 1 or width.shape != lo.shape or x.shape[1] != len(lo):
        raise ValueError("normalization shapes do not match")
    if not np.isfinite(x).all() or not np.isfinite(lo).all() or not np.isfinite(width).all() or np.any(width <= 0):
        raise ValueError("normalization inputs must be finite with positive spans")
    return (x - lo) / width


def trailing_windows(values: np.ndarray, size: int = WINDOW) -> np.ndarray:
    """Return one causal trailing window per row, replicating the first value."""
    x = np.asarray(values, dtype=np.float32)
    if x.ndim != 2 or len(x) == 0 or not np.isfinite(x).all() or size < 1:
        raise ValueError("window input must be a nonempty finite matrix and positive size")
    padded = np.concatenate((np.repeat(x[:1], size - 1, axis=0), x), axis=0)
    return np.stack([padded[i : i + size] for i in range(len(x))])


def _require_torch():
    if torch is None:
        raise RuntimeError("TranAD offline training requires requirements-tranad.txt")


if nn is not None:
    class _PositionEncoding(nn.Module):
        def __init__(self, width: int, length: int = WINDOW, dropout: float = DROPOUT):
            super().__init__()
            positions = torch.arange(length, dtype=torch.float32).unsqueeze(1)
            divisor = torch.exp(torch.arange(0, width, 2, dtype=torch.float32) * (-math.log(10000.0) / width))
            encoding = torch.zeros(length, width, dtype=torch.float32)
            encoding[:, 0::2] = torch.sin(positions * divisor)
            encoding[:, 1::2] = torch.cos(positions * divisor[: encoding[:, 1::2].shape[1]])
            self.register_buffer("encoding", encoding.unsqueeze(0), persistent=True)
            self.dropout = nn.Dropout(dropout)

        def forward(self, x):
            return self.dropout(x + self.encoding[:, : x.shape[1]])


    class TranADReleasedCode(nn.Module):
        """Two-decoder, residual-self-conditioned transformer from released code."""

        def __init__(self, channels: int, window: int = WINDOW):
            super().__init__()
            if channels < 1 or window != WINDOW:
                raise ValueError("this preregistered TranAD arm requires 10-step windows")
            width = 2 * channels
            if width % channels:
                raise ValueError("attention width must be divisible by channel count")
            self.channels = channels
            self.window = window
            self.position = _PositionEncoding(width, window)
            self.encoder = nn.TransformerEncoder(
                nn.TransformerEncoderLayer(
                    d_model=width,
                    nhead=channels,
                    dim_feedforward=FEED_FORWARD,
                    dropout=DROPOUT,
                    batch_first=True,
                ),
                num_layers=1,
            )
            self.decoder1 = nn.TransformerDecoder(
                nn.TransformerDecoderLayer(
                    d_model=width,
                    nhead=channels,
                    dim_feedforward=FEED_FORWARD,
                    dropout=DROPOUT,
                    batch_first=True,
                ),
                num_layers=1,
            )
            self.decoder2 = nn.TransformerDecoder(
                nn.TransformerDecoderLayer(
                    d_model=width,
                    nhead=channels,
                    dim_feedforward=FEED_FORWARD,
                    dropout=DROPOUT,
                    batch_first=True,
                ),
                num_layers=1,
            )
            self.output = nn.Sequential(nn.Linear(width, channels), nn.Sigmoid())

        def _encode(self, source, focus):
            x = torch.cat((source, focus), dim=-1) * math.sqrt(self.channels)
            return self.encoder(self.position(x))

        def forward(self, source):
            if source.ndim != 3 or source.shape[1:] != (self.window, self.channels):
                raise ValueError("TranAD input must have shape (batch, 10, channels)")
            target = source[:, -1:, :].repeat(1, 1, 2)
            memory1 = self._encode(source, torch.zeros_like(source))
            output1 = self.output(self.decoder1(target, memory1))
            # The published/released-code self-conditioning uses first-pass
            # squared reconstruction residuals as the second-pass focus signal.
            focus = (output1 - source) ** 2
            memory2 = self._encode(source, focus)
            output2 = self.output(self.decoder2(target, memory2))
            return output1, output2
else:  # pragma: no cover - the optional dependency is intentionally absent in CI
    class TranADReleasedCode:
        def __init__(self, *args, **kwargs):
            _require_torch()


def score_windows(model, windows: np.ndarray, *, batch_size: int = 256) -> np.ndarray:
    """Return per-channel two-phase absolute reconstruction errors."""
    _require_torch()
    x = np.asarray(windows, dtype=np.float32)
    if x.ndim != 3 or x.shape[1] != WINDOW or not np.isfinite(x).all() or batch_size < 1:
        raise ValueError("score windows must be finite (n, 10, channels) with positive batch size")
    model.eval()
    result = np.empty((len(x), x.shape[2]), dtype=np.float32)
    with torch.inference_mode():
        for start in range(0, len(x), batch_size):
            batch = torch.from_numpy(x[start : start + batch_size])
            first, second = model(batch)
            target = batch[:, -1:, :]
            scores = 0.5 * (first - target).abs() + 0.5 * (second - target).abs()
            result[start : start + len(batch)] = scores[:, 0, :].cpu().numpy()
    if not np.isfinite(result).all():
        raise ValueError("TranAD produced non-finite scores")
    return result
