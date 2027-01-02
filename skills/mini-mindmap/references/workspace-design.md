# Designing a workspace

Use one map when the branches answer one question at a similar depth. Split a branch when it needs an independent argument, several visual steps, or repeated reuse across the workspace. Preserve an existing workspace's naming and ordering conventions.

## Give each tab a job

- **Overview.** A reader who opens only this tab should understand the central relationships. Put the takeaway in each branch and point to the relevant tab for depth.
- **Deep dive.** Give the tab its own question, example and conclusion. End with how the result affects the wider subject.
- **Connections.** Use when a comparison, common mechanism or conflict becomes apparent only across several topics.
- **Exploration.** Capture the most informative remaining questions and what evidence would resolve them.

Use only the roles the content needs. A project may also benefit from a decision record. A small tutorial rarely needs a separate index or history tab.

## Example

| Tab | Root | What the reader learns |
| --- | --- | --- |
| 00 · Overview | How can a sound contain two notes? | A waveform combines oscillations. A spectrum separates their frequencies. |
| 01 · Mixing | What happens when two waves add? | At each instant their heights add, even when peaks cancel. |
| 02 · Detection | How can we test for a frequency? | Matching oscillations accumulate coherently over a suitable window. |

Use short textual directions such as “See 02 · Detection” in notes. Native relations connect topics on a single tab. There is no clickable cross-tab navigation in this format. Check references after renaming or reordering. Tab names are independent of root text and can be set with `add_tab.title`.
