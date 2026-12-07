import { describe, expect, it } from 'bun:test';
import { claudeResetGrants } from '../claude-reset-grants';

describe('claudeResetGrants', () => {
  it('maps the cedar_ember block returned to Claude Code', () => {
    const result = claudeResetGrants({
      cedar_ember: {
        eligible: true,
        ineligible_reason: null,
        cooldown_until: null,
        grants: [
          {
            id: 'full-reset-2611',
            label: 'One full limit reset (November 2026)',
            resets_total: 1,
            resets_left: 0,
            starts_at: '2026-11-10T21:30:00+00:00',
            ends_at: '2026-12-10T22:00:00+00:00',
            clears: ['five_hour', 'seven_day', 7],
            usable_now: false,
            paused: false,
            gives_back_weekly: false,
            type: 'full',
            unavailable_reason: 'unavailable',
          },
          {
            id: 'launch-2610-fable',
            label: 'New model launch: one Fable reset',
            resets_total: 1,
            resets_left: 1,
            ends_at: '2027-03-09T07:59:00+00:00',
            clears: ['five_hour', 'seven_day_overage_included'],
            usable_now: true,
            gives_back_weekly: true,
          },
          { id: 'broken', resets_left: -1 },
          'not-a-grant',
        ],
      },
    });

    expect(result).toEqual({
      eligible: true,
      ineligibleReason: undefined,
      cooldownUntil: undefined,
      grants: [
        {
          id: 'full-reset-2611',
          label: 'One full limit reset (November 2026)',
          resetsTotal: 1,
          resetsLeft: 0,
          startsAt: '2026-11-10T21:30:00.000Z',
          endsAt: '2026-12-10T22:00:00.000Z',
          clears: ['five_hour', 'seven_day'],
          usableNow: false,
          paused: false,
          givesBackWeekly: false,
          type: 'full',
          unavailableReason: 'unavailable',
        },
        {
          id: 'launch-2610-fable',
          label: 'New model launch: one Fable reset',
          resetsTotal: 1,
          resetsLeft: 1,
          startsAt: undefined,
          endsAt: '2027-03-09T07:59:00.000Z',
          clears: ['five_hour', 'seven_day_overage_included'],
          usableNow: true,
          paused: false,
          givesBackWeekly: true,
          type: undefined,
          unavailableReason: undefined,
        },
      ],
    });
  });

  it('keeps an ineligible answer so clients can tell it from a missing block', () => {
    expect(
      claudeResetGrants({
        cedar_ember: { eligible: false, ineligible_reason: 'surface', grants: [] },
      })
    ).toEqual({
      eligible: false,
      ineligibleReason: 'surface',
      cooldownUntil: undefined,
      grants: [],
    });
  });

  it('returns undefined when the block is absent or malformed', () => {
    expect(claudeResetGrants({})).toBeUndefined();
    expect(claudeResetGrants({ cedar_ember: null })).toBeUndefined();
    expect(claudeResetGrants({ cedar_ember: { grants: [] } })).toBeUndefined();
  });
});
