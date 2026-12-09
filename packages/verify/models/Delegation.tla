---- MODULE Delegation ----
EXTENDS Naturals
CONSTANTS ExpiresAt, ExpiryWorks, RevokeWorks
VARIABLES now, revokedAt, usedAfterExpiry, usedAfterRevocation

NeverRevoked == 99

Init ==
  /\ now = 0
  /\ revokedAt = NeverRevoked
  /\ usedAfterExpiry = FALSE
  /\ usedAfterRevocation = FALSE

Usable ==
  /\ (~ExpiryWorks \/ now < ExpiresAt)
  /\ (~RevokeWorks \/ revokedAt = NeverRevoked \/ now < revokedAt)

Tick ==
  /\ now < 3
  /\ now' = now + 1
  /\ UNCHANGED <<revokedAt, usedAfterExpiry, usedAfterRevocation>>

Revoke ==
  /\ revokedAt = NeverRevoked
  /\ revokedAt' = now
  /\ UNCHANGED <<now, usedAfterExpiry, usedAfterRevocation>>

Use ==
  /\ Usable
  /\ usedAfterExpiry' = (usedAfterExpiry \/ (now >= ExpiresAt))
  /\ usedAfterRevocation' = (usedAfterRevocation \/ (now >= revokedAt))
  /\ UNCHANGED <<now, revokedAt>>

Spec ==
  Init /\ [][Tick \/ Revoke \/ Use]_<<now, revokedAt, usedAfterExpiry, usedAfterRevocation>>

TypeOK ==
  /\ now \in 0..3
  /\ revokedAt = NeverRevoked \/ revokedAt \in 0..3
  /\ usedAfterExpiry \in BOOLEAN
  /\ usedAfterRevocation \in BOOLEAN

NoUseAfterExpiry == usedAfterExpiry = FALSE

NoUseAfterRevocation == usedAfterRevocation = FALSE
====
