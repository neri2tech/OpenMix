"""Generate the OpenMix application icon set from one geometric spec.

Run:  python tools/make-app-icon.py

Outputs, all under src/renderer/public/:

    app-icon.png  512x512  window + taskbar icon, loaded by the Electron main process
    favicon.ico   multi-size 16/24/32/48/64/128/256 favicon
    favicon.svg   resolution-independent twin of the same mark

Why a generator instead of a checked-in drawing: the raster icon, the .ico and
the SVG must stay identical. Everything below is derived from the single
normalised spec in the SPEC block, so the three files cannot drift apart, and
re-running the script is the only way to change the logo.

The mark (2026 refresh): a dark rounded tile carrying an open ring — the "O" of
OpenMix — notched at 12 o'clock, with the warm orange Preview bus on the left
and the green Program bus on the right meeting across the bottom of the ring.
Inside the aperture sits a cyan crossfader: a track with a lighter, taller
handle, i.e. the one control an operator actually puts a hand on. The colour
language of the previous icon is kept (orange / green sources feeding a cyan
output) but the composition is new: the ring is no longer cut at 6 o'clock and
the output bar has moved from below the ring into its counter, which is why the
mark now reads as a single glyph instead of two stacked shapes at 16px.
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path

from PIL import Image, ImageDraw

PUBLIC = Path(__file__).resolve().parents[1] / 'src' / 'renderer' / 'public'

# --------------------------------------------------------------------- spec
# All geometry is a fraction of the tile edge (0..1), so the same numbers drive
# the SVG (scaled to the viewBox) and the raster master.
SPEC = {
    'tile_radius': 232 / 1024,
    'tile_top': (0x1A, 0x21, 0x30),
    'tile_bottom': (0x0F, 0x12, 0x19),
    'edge': (0x25, 0x2D, 0x3A),
    'edge_width': 12 / 1024,
    'ring_cx': 512 / 1024,
    'ring_cy': 506 / 1024,
    'ring_radius': 252 / 1024,   # centreline radius
    'ring_width': 132 / 1024,    # stroke thickness — bold enough to read at 16px
    'ring_gap_deg': 18.0,        # half-gap at 12 o'clock: the "open" in OpenMix
    'ring_left': (0xF9, 0x73, 0x16),    # orange  — Preview bus
    'ring_right': (0x22, 0xC5, 0x5E),   # green   — Program bus
    # Crossfader inside the counter: the track spans 2 x 116 / 1024, i.e. about
    # two thirds of the aperture, so the dark gap around it survives at 16px.
    'fader_track': (0x38, 0xBD, 0xF8),  # cyan — output bus
    'fader_x0': 396 / 1024,
    'fader_x1': 628 / 1024,
    'fader_y0': 532 / 1024,
    'fader_y1': 628 / 1024,
    'fader_radius': 30 / 1024,
    'knob': (0x7D, 0xD3, 0xFC),         # lighter cyan — the handle you grab
    'knob_x0': 464 / 1024,
    'knob_x1': 560 / 1024,
    'knob_y0': 504 / 1024,
    'knob_y1': 656 / 1024,
    'knob_radius': 24 / 1024,
}

MASTER = 2048  # rendered edge; everything else is downsampled from it
ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]
SVG_VIEWBOX = 64.0


def rgba(colour: tuple[int, int, int], alpha: int = 255) -> tuple[int, int, int, int]:
    return (colour[0], colour[1], colour[2], alpha)


def arc_band(
    cx: float,
    cy: float,
    radius: float,
    width: float,
    start_deg: float,
    end_deg: float,
    steps: int = 480,
) -> list[tuple[float, float]]:
    """A closed polygon for a circular stroke segment with radial (butt) ends.

    Pillow's own ``arc()`` has no usable width semantics across versions, so the
    band is built explicitly: outer edge forward, inner edge back. Angles are
    measured from 3 o'clock and grow clockwise, matching screen coordinates.
    """
    outer: list[tuple[float, float]] = []
    inner: list[tuple[float, float]] = []
    for i in range(steps + 1):
        deg = start_deg + (end_deg - start_deg) * i / steps
        rad = math.radians(deg)
        cos, sin = math.cos(rad), math.sin(rad)
        outer.append((cx + (radius + width / 2) * cos, cy + (radius + width / 2) * sin))
        inner.append((cx + (radius - width / 2) * cos, cy + (radius - width / 2) * sin))
    return outer + inner[::-1]


def check_spec() -> None:
    """Fail loudly if the crossfader would poke outside the ring's aperture.

    The raster, the .ico and the SVG all derive from these numbers, so a
    collision would ship in all three at once. Cheap to test, so test it rather
    than discover it in a screenshot.
    """
    counter = SPEC['ring_radius'] - SPEC['ring_width'] / 2
    for name in ('fader', 'knob'):
        for x in (SPEC[f'{name}_x0'], SPEC[f'{name}_x1']):
            for y in (SPEC[f'{name}_y0'], SPEC[f'{name}_y1']):
                reach = math.hypot(x - SPEC['ring_cx'], y - SPEC['ring_cy'])
                if reach > counter:
                    raise SystemExit(
                        f'{name} corner ({x:.3f}, {y:.3f}) reaches {reach:.3f}, '
                        f'beyond the ring counter ({counter:.3f})'
                    )


def render_master() -> Image.Image:
    size = MASTER
    spec = SPEC

    # --- tile: vertical gradient masked by a rounded square -------------------
    ramp = Image.new('RGB', (1, 2))
    ramp.putpixel((0, 0), spec['tile_top'])
    ramp.putpixel((0, 1), spec['tile_bottom'])
    tile = ramp.resize((size, size), Image.BICUBIC).convert('RGBA')

    mask = Image.new('L', (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [0, 0, size - 1, size - 1], radius=round(spec['tile_radius'] * size), fill=255
    )
    tile.putalpha(mask)

    # --- mark -----------------------------------------------------------------
    layer = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)

    cx = spec['ring_cx'] * size
    cy = spec['ring_cy'] * size
    radius = spec['ring_radius'] * size
    width = spec['ring_width'] * size
    gap = spec['ring_gap_deg']

    # A single notch at 12 o'clock, so the two bus colours meet across the
    # bottom of the ring instead of being cut in two places.
    draw.polygon(arc_band(cx, cy, radius, width, -90 + gap, 90), fill=rgba(spec['ring_right']))
    draw.polygon(arc_band(cx, cy, radius, width, 90, 270 - gap), fill=rgba(spec['ring_left']))

    # --- crossfader: track first, handle on top -------------------------------
    draw.rounded_rectangle(
        [
            round(spec['fader_x0'] * size),
            round(spec['fader_y0'] * size),
            round(spec['fader_x1'] * size),
            round(spec['fader_y1'] * size),
        ],
        radius=round(spec['fader_radius'] * size),
        fill=rgba(spec['fader_track']),
    )
    draw.rounded_rectangle(
        [
            round(spec['knob_x0'] * size),
            round(spec['knob_y0'] * size),
            round(spec['knob_x1'] * size),
            round(spec['knob_y1'] * size),
        ],
        radius=round(spec['knob_radius'] * size),
        fill=rgba(spec['knob']),
    )

    # --- inner edge -----------------------------------------------------------
    draw.rounded_rectangle(
        [0, 0, size - 1, size - 1],
        radius=round(spec['tile_radius'] * size),
        outline=rgba(spec['edge']),
        width=max(1, round(spec['edge_width'] * size)),
    )

    return Image.alpha_composite(tile, layer)


def svg_mark() -> str:
    """The same spec as an SVG, so the favicon matches the raster icon."""
    spec = SPEC
    k = SVG_VIEWBOX
    cx = spec['ring_cx'] * k
    cy = spec['ring_cy'] * k
    radius = spec['ring_radius'] * k
    width = spec['ring_width'] * k
    gap = spec['ring_gap_deg']

    def point(deg: float) -> tuple[float, float]:
        rad = math.radians(deg)
        return cx + radius * math.cos(rad), cy + radius * math.sin(rad)

    def arc(start_deg: float, end_deg: float, colour: str) -> str:
        x0, y0 = point(start_deg)
        x1, y1 = point(end_deg)
        # sweep-flag 1 draws clockwise with y growing downwards, i.e. exactly the
        # direction the angles above increase in.
        return (
            f'    <path d="M {x0:.3f} {y0:.3f} A {radius:.3f} {radius:.3f} 0 0 1 {x1:.3f} {y1:.3f}"\n'
            f'          stroke="{colour}" stroke-width="{width:.3f}" fill="none" />'
        )

    def box(name: str, colour: str) -> str:
        x0, x1 = spec[f'{name}_x0'] * k, spec[f'{name}_x1'] * k
        y0, y1 = spec[f'{name}_y0'] * k, spec[f'{name}_y1'] * k
        return (
            f'  <rect x="{x0:.3f}" y="{y0:.3f}"\n'
            f'        width="{x1 - x0:.3f}" height="{y1 - y0:.3f}"\n'
            f'        rx="{spec[f"{name}_radius"] * k:.3f}" fill="{colour}" />'
        )

    hexed = lambda c: '#%02x%02x%02x' % c  # noqa: E731

    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {k:.0f} {k:.0f}">
  <!-- Generated by tools/make-app-icon.py — edit the SPEC there, not here. -->
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="{hexed(spec['tile_top'])}" />
      <stop offset="1" stop-color="{hexed(spec['tile_bottom'])}" />
    </linearGradient>
  </defs>
  <rect width="{k:.0f}" height="{k:.0f}" rx="{spec['tile_radius'] * k:.3f}" fill="url(#tile)"
        stroke="{hexed(spec['edge'])}" stroke-width="{spec['edge_width'] * k:.3f}" />
{arc(-90 + gap, 90, hexed(spec['ring_right']))}
{arc(90, 270 - gap, hexed(spec['ring_left']))}
{box('fader', hexed(spec['fader_track']))}
{box('knob', hexed(spec['knob']))}
</svg>
'''


def main() -> None:
    parser = argparse.ArgumentParser(description='Write the OpenMix icon set.')
    parser.add_argument(
        '--out',
        default=str(PUBLIC),
        help='target directory (default: src/renderer/public)',
    )
    out = Path(parser.parse_args().out)
    out.mkdir(parents=True, exist_ok=True)

    check_spec()
    master = render_master()

    png_path = out / 'app-icon.png'
    master.resize((512, 512), Image.LANCZOS).save(png_path, 'PNG', optimize=True)

    ico_path = out / 'favicon.ico'
    master.save(ico_path, 'ICO', sizes=[(s, s) for s in ICO_SIZES])

    svg_path = out / 'favicon.svg'
    svg_path.write_text(svg_mark(), encoding='utf-8')

    for path in (png_path, ico_path, svg_path):
        print(f'{path}  {path.stat().st_size} bytes')
    print(f'favicon.ico sizes: {ICO_SIZES}')


if __name__ == '__main__':
    main()
