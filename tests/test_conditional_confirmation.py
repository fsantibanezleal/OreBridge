import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from evaluate_conditional_confirmation import paired_fpr  # noqa: E402


def test_paired_fpr_uses_seed_blocks():
    def rows(counts):
        return [{'seed': s, 'numeric': {'fp': fp, 'tn': 100 - fp}}
                for s, fp in enumerate(counts)]

    result = paired_fpr(rows([1, 2, 3]), rows([3, 4, 5]))
    assert result['difference'] == pytest.approx(-.02)
    assert result['ci95'] == pytest.approx([-.02, -.02])
    with pytest.raises(ValueError):
        paired_fpr(rows([1]), rows([1, 2]))
    with pytest.raises(ValueError):
        paired_fpr([{'seed': 0, 'numeric': {'fp': 0, 'tn': 0}}], rows([1]))
