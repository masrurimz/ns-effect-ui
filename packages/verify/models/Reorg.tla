---- MODULE Reorg ----
EXTENDS Naturals
CONSTANTS EffectiveAt, DueGuardWorks
VARIABLES now, appliedAt, applyCount, parent

NeverApplied == 99

Init ==
  /\ now = 0
  /\ appliedAt = NeverApplied
  /\ applyCount = 0
  /\ parent = "old"

Tick ==
  /\ now < 3
  /\ now' = now + 1
  /\ UNCHANGED <<appliedAt, applyCount, parent>>

Apply ==
  /\ appliedAt = NeverApplied
  /\ (~DueGuardWorks \/ now >= EffectiveAt)
  /\ appliedAt' = now
  /\ applyCount' = applyCount + 1
  /\ parent' = "new"
  /\ now' = now

Spec ==
  Init /\ [][Tick \/ Apply]_<<now, appliedAt, applyCount, parent>>

TypeOK ==
  /\ now \in 0..3
  /\ appliedAt = NeverApplied \/ appliedAt \in 0..3
  /\ applyCount \in 0..3
  /\ parent \in {"old", "new"}

AppliedImpliesDue ==
  appliedAt = NeverApplied \/ appliedAt >= EffectiveAt

AppliedAtMostOnce == applyCount <= 1

NewParentImpliesApplied ==
  parent = "old" \/ appliedAt # NeverApplied
====
