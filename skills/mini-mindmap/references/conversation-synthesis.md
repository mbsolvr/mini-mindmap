# Turning dialogue into a reusable map

Recover the state of the discussion from the available turns. If context is partial, describe the gap. Do not imply that inaccessible parts were reviewed.

1. Identify the goal, constraints, turning points, examples and unanswered questions. Track who proposed each consequential idea and whether the user accepted, qualified, deferred or rejected it.
2. Group by the question each exchange resolves. Merge repeated explanations. Retain chronology where the order explains a change in reasoning.
3. Put the current conclusion in the topic. Put the deciding evidence, rejected alternatives and important caveats in its note. Preserve unresolved disagreements as questions. A participant's suggestion stays a proposal until there is evidence of agreement.
4. Remove conversational filler and unrelated personal details. Keep names, dates, owners and commitments only when supported and useful. Mark new analysis separately if the user asked to extend the discussion.

## Example

The assistant suggests automatic synchronization. The user chooses file import for the first release to avoid running a service and asks to revisit synchronization after testing. The map could contain this branch.

```markdown
- First release uses file import `Decision`
  > Keep the prototype usable without a running service.
  - Test the import workflow
  - Would synchronization reduce repeated work? `Open question`
```

When handing off to a future session, make the current decision, its rationale and the next unresolved question easy to find without replaying the transcript.
