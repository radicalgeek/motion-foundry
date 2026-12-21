# Authored motion and deck clips

Use authored layers when an action, reveal or response needs its own timing. The
same scene renders in Studio, in a full video or as a clip with a poster for a
deck. [Evidence before release](../examples/evidence-gate-motion/project.motion.json)
is a complete two-scene example with staggered arrivals, an evidence counter,
parented tiles and a reaction at the gate.

## Keyframes

`layer.animation` accepts independent arrays of `{at, value, easing?}`. `at` is
in seconds from the start of the scene. Use strictly increasing times in each
array. The first and last values hold outside the keyed interval. Easing on a
key applies **from that key to the next** and defaults to `linear`. Choose
`ease-in`, `ease-out`, `ease-in-out` or `hold` (an instantaneous change at the
next key).

| Channel | Meaning | Default |
|---|---|---|
| `x`, `y` | Offset from the authored position as a fraction of frame width or height | `0` |
| `rotation` | Clockwise degrees about the layer's `x`, `y` | `0` |
| `scaleX`, `scaleY` | Positive scale about the same pivot | `1` |
| `opacity` | Visibility from 0 to 1 | Existing cue or 1 |
| `value` | Rounded number after the text layer's `content` prefix | Omitted |

Use a `type: "group"` layer and set `parentId` on the layers that travel with it.
Children use the same normalised canvas coordinates as independent layers. The
group's `x`, `y` set its pivot. Groups can nest and their order determines where
their subtree paints. Put the leader's big movement on the group and give
attached components their own short reactions where those have a purpose.

```json
{
  "id": "assembly",
  "type": "group",
  "x": 0.5,
  "y": 0.5,
  "animation": {
    "x": [
      { "at": 0, "value": -0.1, "easing": "ease-in" },
      { "at": 0.5, "value": 0.015, "easing": "ease-out" },
      { "at": 0.8, "value": 0 }
    ]
  }
}
```

With `templateGraphics: false`, the explicit layers supply the scene. Use
`render.chrome: false` when the scene supplies all its own graphics. Existing
layer cues and templates keep their established rendering. Keyframes act on
SVG graphics layers. Video tracks continue to use their compositing controls.

## Render a scene for a deck

Register the example on a local Motion Foundry API, then render its second scene
as a deck asset or render the full project as a video:

```bash
curl -fsS http://localhost:4310/api/projects \
  -H 'Content-Type: application/json' \
  --data-binary @examples/evidence-gate-motion/project.motion.json
node apps/cli/dist/index.js render-scene evidence-gate-motion --scene evidence-gate --wait
node apps/cli/dist/index.js render evidence-gate-motion --wait
```

Studio offers **Export scene** and links to both the clip and poster in Renders.
The API and CLI accept an absolute `posterFrame` / `--poster-frame` within the
scene. The default is the last visible frame. The PNG is extracted from the
composited video. The render manifest records the original half-open frame
range in `sourceRange`. Caption sidecars for the clip use local time, and
picture and audio are sampled on the full project clock before rebasing.

Author an editable deck in its native tool. Place the rendered motion as a
media asset and provide the poster as fallback where playback is unavailable.
Test both states in the recipient's presentation application. Slides containing
editable evidence can use the poster as a visual while leaving relevant data
and explanatory labels editable on the slide.

## Vector primitives

Shape layers draw filled rounded rectangles by default. Set `data.geometry` to
`ellipse` for circles and ellipses; choose `data.outline: true` and optionally
`data.strokeWidth` for an outline. Set `data.radius` on rectangles to control
corner rounding, including zero for a square corner. Colours use brand tokens.
These shapes support the same parenting and animation channels as other layers.

Polyline shape layers accept `data.geometry: "polyline"`, a `data.points`
array of `[x, y]` pairs relative to the shape bounds, and `data.strokeWidth`.
A `value` keyframe track from 0 to 1 draws the line. Polygon shape layers use
`data.geometry: "polygon"` with the same point format and support filled or
outlined geometry. All shapes use semantic brand colours and support groups.

## Curved travel and expressive settling

`cubicMotion(points, start, end, steps?)` samples four Bézier control points
into standard x/y keyframes. Points are offsets in frame fractions, so the
result can be saved in an ordinary project with no runtime dependency on the
helper. `springTrack(start, end, from, to, steps?)` generates a deterministic
damped overshoot ending exactly at the target. Apply it to scale, position or
rotation where the resulting values meet the channel validation rules. Review
movement at playback speed and use restraint when the material calls for it.
