---- MODULE AgentWrite ----
EXTENDS Naturals, FiniteSets

CONSTANTS Writers, LockDelegation, ConsumeChecksPending

VARIABLES pc, shareHolders, approvalStatus, approvalLock,
          revokePc, delegationRevoked, commits, commitAfterRevoke

vars == <<pc, shareHolders, approvalStatus, approvalLock,
          revokePc, delegationRevoked, commits, commitAfterRevoke>>

NoOne == "none"

Init ==
  /\ pc = [w \in Writers |-> "start"]
  /\ shareHolders = {}
  /\ approvalStatus = "pending"
  /\ approvalLock = NoOne
  /\ revokePc = "idle"
  /\ delegationRevoked = FALSE
  /\ commits = 0
  /\ commitAfterRevoke = FALSE

Abort(w) ==
  /\ pc' = [pc EXCEPT ![w] = "aborted"]
  /\ shareHolders' = shareHolders \ {w}
  /\ approvalLock' = IF approvalLock = w THEN NoOne ELSE approvalLock

ReadGrants(w) ==
  /\ pc[w] = "start"
  /\ ~(LockDelegation /\ revokePc = "updated")
  /\ IF delegationRevoked
       THEN /\ Abort(w)
       ELSE /\ pc' = [pc EXCEPT ![w] = "granted"]
            /\ shareHolders' = IF LockDelegation THEN shareHolders \cup {w} ELSE shareHolders
            /\ UNCHANGED approvalLock
  /\ UNCHANGED <<approvalStatus, revokePc, delegationRevoked, commits, commitAfterRevoke>>

Gate(w) ==
  /\ pc[w] = "granted"
  /\ IF delegationRevoked \/ approvalStatus # "pending"
       THEN Abort(w)
       ELSE /\ pc' = [pc EXCEPT ![w] = "gated"]
            /\ UNCHANGED <<shareHolders, approvalLock>>
  /\ UNCHANGED <<approvalStatus, revokePc, delegationRevoked, commits, commitAfterRevoke>>

Consume(w) ==
  /\ pc[w] = "gated"
  /\ approvalLock \in {NoOne, w}
  /\ IF ConsumeChecksPending /\ approvalStatus # "pending"
       THEN Abort(w)
       ELSE /\ pc' = [pc EXCEPT ![w] = "consumed"]
            /\ approvalLock' = w
            /\ UNCHANGED shareHolders
  /\ UNCHANGED <<approvalStatus, revokePc, delegationRevoked, commits, commitAfterRevoke>>

Commit(w) ==
  /\ pc[w] = "consumed"
  /\ pc' = [pc EXCEPT ![w] = "committed"]
  /\ approvalStatus' = "consumed"
  /\ approvalLock' = NoOne
  /\ shareHolders' = shareHolders \ {w}
  /\ commits' = commits + 1
  /\ commitAfterRevoke' = (commitAfterRevoke \/ revokePc = "done")
  /\ UNCHANGED <<revokePc, delegationRevoked>>

RevokeUpdate ==
  /\ revokePc = "idle"
  /\ shareHolders = {}
  /\ revokePc' = "updated"
  /\ UNCHANGED <<pc, shareHolders, approvalStatus, approvalLock, delegationRevoked, commits, commitAfterRevoke>>

RevokeCommit ==
  /\ revokePc = "updated"
  /\ revokePc' = "done"
  /\ delegationRevoked' = TRUE
  /\ UNCHANGED <<pc, shareHolders, approvalStatus, approvalLock, commits, commitAfterRevoke>>

Next ==
  \/ \E w \in Writers : ReadGrants(w) \/ Gate(w) \/ Consume(w) \/ Commit(w)
  \/ RevokeUpdate
  \/ RevokeCommit

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ pc \in [Writers -> {"start", "granted", "gated", "consumed", "committed", "aborted"}]
  /\ shareHolders \subseteq Writers
  /\ approvalStatus \in {"pending", "consumed"}
  /\ approvalLock \in Writers \cup {NoOne}
  /\ revokePc \in {"idle", "updated", "done"}
  /\ delegationRevoked \in BOOLEAN
  /\ commits \in 0..Cardinality(Writers)
  /\ commitAfterRevoke \in BOOLEAN

ApprovalAtMostOnce == commits <= 1

NoWriteAfterRevoke == commitAfterRevoke = FALSE
====
