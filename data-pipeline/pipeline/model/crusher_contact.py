"""Bounded normal-contact experiment using the released CrushDEM engine."""

import importlib.metadata
import math


def crushdem_contact_check(restitution: float = .5, step_fraction: float = .05) -> dict:
    """Run an isolated, equal-mass head-on collision in SI units."""
    if isinstance(restitution, bool) or not isinstance(restitution, (int, float)) or not 0 < restitution <= 1:
        raise ValueError("restitution must be finite and in (0, 1]")
    if isinstance(step_fraction, bool) or not isinstance(step_fraction, (int, float)) or not .005 <= step_fraction <= .1:
        raise ValueError("step fraction must be in [0.005, 0.1]")
    version = importlib.metadata.version("crushdem")
    if version != "0.12.0":
        raise ValueError(f"crushdem: expected 0.12.0, got {version}")
    from crushdem import ContactTable, Material, PairParams, ParticleState, Simulation, stable_time_step

    rock = Material("rock", youngs_modulus=1e8, poisson=.25, density=2700.)
    table = ContactTable.build([rock], default=PairParams(restitution=restitution, friction=0.))
    state = ParticleState.from_arrays([[0., 0., 0.], [.010001, 0., 0.]], [.005, .005], table,
                                      vel=[[.5, 0., 0.], [-.5, 0., 0.]])
    dt = stable_time_step(state, table, step_fraction)
    sim = Simulation(state, table, dt=dt, gravity=(0., 0., 0.))
    sim.run(2000)
    after = sim.state()
    ratio = float(after.vel[1, 0] - after.vel[0, 0])
    velocity_sum = float(after.vel[:, 0].sum())
    if not all(math.isfinite(v) for v in (dt, ratio, velocity_sum)) or ratio <= 0:
        raise ValueError("crushdem: contact did not finish with finite separating velocities")
    return {"restitution": restitution, "dt_s": float(dt),
            "rebound_ratio": ratio, "velocity_sum_m_s": velocity_sum}
