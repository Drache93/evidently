# Pictures in the PR's evidence block: requirements

## What was asked

Copied from the conversation on 2026-12-14, about a PR whose evidence block showed every picture with its rule folded under it, and the output image inside each:

> We're no longer adding SVG version right?
>
> this PR i saw [link to the PR]
> every image, had a folded in bit for the rule -> and the whole SVG inside
> That's mad. We dont need all that duplicated. What we do need is good clarity what the picture is showing. Right now unclear if it's a rule or a scenario. Feel like picture should be per rule we turned from green to red? with one picture showing multiple if needed? Correct, or will that hide things?

The reply agreed, and proposed: lead with the rules the change made pass (and failing ones), each picture once with every rule it shows in its caption; fold pictures of rules already met before the change under "Also shown"; keep a rule's reason for having no picture; list, not show, pictures no rule names. Then:

> go ahead, drop the SVG too. SVG generation shouldnt be lost as a feature in case people want it

## Proposed acceptance criteria

These need confirming.

**AC1:** The PR block doesn't draw evidently's output as an image unless asked; the output stays as text at the top.

**AC2:** Asked for (`evidently pr --image`, the action's `image: true`), the image is still drawn, pushed with the screenshots and shown, folded, as before.

**AC3:** Every picture the run took is in the block exactly once: shown, or listed. Nothing is dropped.

**AC4:** A picture's caption names every rule it shows, by ID and title, and says where it was taken (scenario, lane, seed, step).

**AC5:** Pictures of rules this change made pass, or of failing rules, come first, shown inline. Pictures only of rules already met before the change are folded under "Also shown". Pictures no rule names are listed under "Not tied to a rule", not shown.

**AC6:** A rule this change made pass (or a failing one) that shows no picture says why, with its `shots: none` reason.
