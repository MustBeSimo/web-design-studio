# Interaction design

Use interaction to let the visitor understand the subject by changing it.

## Subject, action, consequence

Define three connected parts:

1. **Subject:** the thing being examined.
2. **Action:** a scroll segment, drag, pointer move, range input, toggle, or button.
3. **Consequence:** an immediate visual or spatial change that teaches something.

Good controls expose a meaningful parameter: material finish, layer separation,
density, route position, comparison state, or camera point of view. Weak controls
change a label while the scene stays the same.

## Control requirements

- Prefer native buttons, range inputs, and disclosure elements.
- Give every control a visible label and keyboard path.
- Show the current value only when it aids understanding.
- Provide reset when the visitor can lose the starting composition in a way the same
  control cannot simply undo, such as several adjusted parameters; a two-state
  comparison whose endpoints are one gesture apart needs none.
- Provide pause for recurring decorative motion.
- Keep the control close enough to the scene that cause and effect are obvious.
- Do not require a precise drag gesture for essential content. For a before/after
  comparison, drive the divider from a native range input so keyboard, touch and
  screen readers share one control. Let a tap anywhere on the comparison move the
  divider, either by sizing the range over the comparison or by having the tap set
  the same range value. Add `aria-valuetext` when it adds meaning, such as
  "60% after", and keep it in sync with the divider.
- For a custom horizontal drag region, set `touch-action: pan-y pinch-zoom` so the
  page can still scroll and zoom, and check that a vertical swipe starting on the
  control scrolls the page.

## Motion and state

Render the first useful state without interaction. Preserve state changes when the
control receives keyboard input. If the scene is expensive, schedule one render per
frame and pause its loop when hidden.

Reduced motion should settle the scene and remove automatic drift. Manual changes
can remain when they are direct, brief, and do not produce disorienting travel.

## Proof

Test the scene region itself at two control endpoints. For a continuous control
(range or drag), also test one intermediate value, reached by drag and by keyboard,
before and after a resize: a divider or marker must sit exactly where the scene
changes. For a two-state control such as a toggle or disclosure, operate it by
keyboard and check its visible and announced state on each activation. A text-value change does not prove the visual
reacted. If reset is provided, confirm it restores the starting state. Confirm pause
stops the recurring change and no errors occur during repeated interaction.
