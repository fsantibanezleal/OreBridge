"""Declared input coverage for the read-only gateway's executable models."""

from . import live_bedblend, live_milldem, live_minehaul, live_reconciliation


def engine_input_coverage(config, bindings):
    """Report mapping prerequisites only. This does not execute or validate a model."""
    by_tag = {row['tag_id']: row for row in bindings}

    def configuration(path, loader):
        if not path:
            return 'not_configured'
        try:
            loader(path)
        except (OSError, ValueError, TypeError):
            return 'invalid'
        return 'configured'

    def coverage(tags, basis=None, config_state='not_required'):
        missing = sorted(tag for tag in tags if tag not in by_tag)
        wrong_basis = sorted(tag for tag in tags if tag in by_tag and basis
                             and by_tag[tag]['freshness_basis'] != basis)
        policies = {by_tag[tag]['freshness_basis'] for tag in tags if tag in by_tag}
        mixed_basis = len(policies) > 1
        return {'required_tags': list(tags), 'missing_tags': missing,
                'incompatible_basis_tags': wrong_basis, 'mixed_basis': mixed_basis,
                'configuration': config_state,
                'declared_inputs_complete': not missing and not wrong_basis and not mixed_basis
                    and config_state in ('configured', 'not_required')}

    return {
        'flotation_rougher': coverage(live_reconciliation.TAGS),
        'flotation_cleaner': coverage(tuple(f'FL2.{name}' for name in ('feed', 'concentrate', 'tailings'))),
        'milldem_sag': coverage(tuple(tag[0] for tag in live_milldem.TAGS), config_state=configuration(
            config.milldem_config_path, live_milldem.load_geometry)),
        'minehaul_trk': coverage(tuple(tag[0] for tag in live_minehaul.TAGS), config_state=configuration(
            config.minehaul_config_path, live_minehaul.load_config)),
        'bedblend_rom': coverage(live_bedblend.TAGS, basis='source', config_state=configuration(
            config.bedblend_config_path, live_bedblend.load_config)),
    }
