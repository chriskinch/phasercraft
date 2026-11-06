# Ascended-school spells (#693): completion audit

Snapshot: 2026-11-06, main `5899408`. Epic:
[#693](https://github.com/chriskinch/phasercraft/issues/693).
This records implementation separately from issue checkboxes and acceptance
proof; it does not close issues automatically. Update the snapshot as work lands.

## Remaining delivery

- [ ] Review and merge Glass Spire [#852](https://github.com/chriskinch/phasercraft/pull/852)
      to finish #729, the twenty-first combo spell. The other twenty are on main.
- [ ] Add Forked Bolt construct relays. Its current relay query reads minions
      only; #709 adds a separate constructs group. Include tests for owned,
      active tagged constructs, mixed relays and unchanged damage/jump budgets.
- [ ] Resolve #708 performance acceptance with a matched 50-enemy baseline and
      physical-device evidence. #842's cloud timings missed the target; merged
      infrastructure is not proof of a device pass. See [performance.md](performance.md).
- [ ] Align Second Dawn's source-of-truth design/resource documentation and #726
      with the merged #848 payload (expiry detonation, magic-power healing,
      nearby damage, 30-second cooldown starting on detonation).

## Issue reconciliation after review

These issues remain open despite merged implementations. Check outstanding
acceptance evidence before closing; preserve unresolved verification explicitly.

| Issue                                                        | Merged implementation                                      | Remaining reconciliation                                                                                                             |
| ------------------------------------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| [#705](https://github.com/chriskinch/phasercraft/issues/705) | [#843](https://github.com/chriskinch/phasercraft/pull/843) | Record current validation/performance evidence and close when accepted.                                                              |
| [#708](https://github.com/chriskinch/phasercraft/issues/708) | [#842](https://github.com/chriskinch/phasercraft/pull/842) | Keep performance acceptance open until evidence resolves it.                                                                         |
| [#725](https://github.com/chriskinch/phasercraft/issues/725) | [#847](https://github.com/chriskinch/phasercraft/pull/847) | Replace old 3-second/recent-banes proposal with approved 4/5/6-second restoration, full cleanse and power boon; reconcile and close. |
| [#726](https://github.com/chriskinch/phasercraft/issues/726) | [#848](https://github.com/chriskinch/phasercraft/pull/848) | Reconcile final payload and visual evidence; close when accepted.                                                                    |

## Epic checklist reconciliation

- Enabling work #694–#697 and boss CC resistance #108 are completed.
- Shared systems #698, #699, #701–#704, #706, #707, #709, #731, #739 and
  #741 are completed; #705 and #708 implementations are merged as above.
- #700 is superseded, closed as not planned. Keep that distinction; do not
  resurrect a separate marks tracker.
- Spells #710–#724, #727, #728 and #730 are completed. #725 and #726 are merged
  but need issue reconciliation. #729 remains open with implementation in #852.
- Raise Undead #82, included as a base-school child, is completed.
- Update #693's stale checkboxes using those states; keep construct relays and
  performance acceptance visible until resolved.

Close #693 after Glass Spire lands, the promised construct interaction is
implemented, acceptance evidence is resolved and the issue/spec records agree.
Ranger pet #81, Kill Command #83, Snare Trap bleed #91 and status unification #639
are related work outside this epic, not additional combo-spell delivery blockers.
