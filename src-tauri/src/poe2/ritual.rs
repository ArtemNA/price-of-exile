//! The Ritual window ("Favours") on a picture of the game: where its grid stands, and which item each
//! picture in it is. Items there show no text, so they are told by their picture, compared with small
//! copies of the game's own icons (`ritual-icons.bin`, built by games/poe2/scripts/ritual-icons.mjs).
//! Nothing of Windows here: a picture in, items out.

use std::io::Read;
use std::sync::LazyLock;

use crate::constants::{
    RITUAL_CELL, RITUAL_CLOSE_CALL, RITUAL_CLOSE_CALL_GREY, RITUAL_COLUMNS as COLUMNS, RITUAL_LINE_CONTRAST, RITUAL_LINE_SHARE, RITUAL_LINES_SEEN,
    RITUAL_MIN_SCORE, RITUAL_MIN_SCORE_CELL, RITUAL_ROWS as ROWS, RITUAL_SURE_LEAD, RITUAL_TOP,
};

/// Pixels per cell of the first, rough comparison, and how many icons of a size go on to the exact one.
const ROUGH: usize = 8;
const ROUGH_KEPT: usize = 12;
/// Pixels per cell of the exact comparison of single cells, and of the one that tells greyed omens apart.
const EXACT_CELL: usize = 24;
const CLOSE_UP: usize = 48;
/// How far the exact comparison moves the picture, in its own pixels, for a grid found a little off.
const SHIFT: isize = 2;

/// Where the grid of cells stands in a picture.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Grid {
    pub x: f64,
    pub y: f64,
    pub cell: f64,
}

/// An item of the window. `names` is empty for one that was not recognized.
#[derive(Clone, Debug, PartialEq)]
pub struct Found {
    pub column: usize,
    pub row: usize,
    pub width: usize,
    pub height: usize,
    /// The items with this picture ("UNIQUE::Mageblood"), the best match first.
    pub names: Vec<String>,
    /// Items whose picture is too like it to be sure (omens differ in colour only, and an item that cannot be bought is grey).
    pub others: Vec<String>,
    pub score: f32,
}

/// A picture of the screen: BGRA, rows from the top.
#[derive(Clone, Copy)]
pub struct Picture<'a> {
    pub pixels: &'a [u8],
    pub width: usize,
    pub height: usize,
}

impl Picture<'_> {
    fn grey(&self, x: usize, y: usize) -> f32 {
        let p = (y * self.width + x) * 4;
        luma([f32::from(self.pixels[p]), f32::from(self.pixels[p + 1]), f32::from(self.pixels[p + 2])])
    }
}

fn luma([b, g, r]: [f32; 3]) -> f32 {
    b * 0.114 + g * 0.587 + r * 0.299
}

/// The mean of a colour's strongest and weakest channel.
fn lightness([b, g, r]: [f32; 3]) -> f32 {
    (b.max(g).max(r) + b.min(g).min(r)) / 2.0
}

/// Between the two: nearest to how the game greys an item that cannot be bought.
fn greyed(p: [f32; 3]) -> f32 {
    (lightness(p) + luma(p)) / 2.0
}

/// How the game greys an item, as far as screenshots tell: some fit one of these best, some another. An omen
/// that all of them name is that one for sure; the first is right most often where they differ.
const GREYS: [fn([f32; 3]) -> f32; 3] = [greyed, lightness, luma];

/// How the game draws an item's cells: the colour under it, and whether the frame and the seal of a
/// deferred item lie over it (those parts are left out of the comparison).
struct Look {
    under: [f32; 3],
    deferred: bool,
}

const LOOKS: [Look; 3] = [
    Look { under: [45.0, 8.0, 10.0], deferred: false },
    // The character cannot use it.
    Look { under: [8.0, 8.0, 75.0], deferred: false },
    Look { under: [28.0, 12.0, 12.0], deferred: true },
];

/// One icon as the comparison takes it: for each look its colours and its greys, mean 0, length 1.
struct Shape {
    colour: [Vec<f32>; LOOKS.len()],
    grey: [Vec<f32>; LOOKS.len()],
}

struct Icon {
    names: Vec<String>,
    rough: Shape,
    exact: Shape,
    /// An omen's picture at `CLOSE_UP` pixels per cell (BGRA premultiplied); empty for other items.
    close_up: Vec<[f32; 4]>,
}

/// The icons that take the same cells.
struct Size {
    width: usize,
    height: usize,
    /// Pixels per cell of the exact comparison.
    exact: usize,
    rough_masks: [Vec<bool>; LOOKS.len()],
    exact_masks: [Vec<bool>; LOOKS.len()],
    icons: Vec<Icon>,
}

static SIZES: LazyLock<Vec<Size>> = LazyLock::new(|| read_icons(include_bytes!("ritual-icons.bin")));

/// The pixels to compare: not the stack's count (top left), nor a deferred item's seal (bottom right)
/// and frame; every item's edge is left out too, the grid's lines run there.
fn mask(width: usize, height: usize, cell: usize, deferred: bool) -> Vec<bool> {
    let (w, h) = (width * cell, height * cell);
    let part = |of_24: usize| (of_24 * cell).div_ceil(24);
    let edge = part(if deferred { 3 } else { 1 });
    let (count_w, count_h) = if deferred { (part(9), part(10)) } else { (part(8), part(9)) };
    let corner = part(if deferred { 12 } else { 10 });
    (0..w * h)
        .map(|i| {
            let (x, y) = (i % w, i / w);
            let inside = x >= edge && y >= edge && x + edge < w && y + edge < h;
            inside && !(x < count_w && y < count_h) && !(x + corner >= w && y + corner >= h)
        })
        .collect()
}

/// The masked values with mean 0 (each channel its own) and length 1: two such multiplied give their likeness, 1 at most.
fn normalize<const N: usize>(values: impl Iterator<Item = [f32; N]>, mask: &[bool], out: &mut Vec<f32>) {
    out.clear();
    let mut mean = [0.0f32; N];
    for (value, _) in values.zip(mask).filter(|(_, on)| **on) {
        for c in 0..N {
            mean[c] += value[c];
        }
        out.extend_from_slice(&value);
    }
    let count = (out.len() / N).max(1) as f32;
    let mut length = 0.0;
    for value in out.chunks_exact_mut(N) {
        for c in 0..N {
            value[c] -= mean[c] / count;
            length += value[c] * value[c];
        }
    }
    let length = length.sqrt().max(1e-3);
    out.iter_mut().for_each(|v| *v /= length);
}

fn dot(a: &[f32], b: &[f32]) -> f32 {
    let (a8, a_rest) = a.as_chunks::<8>();
    let (b8, b_rest) = b.as_chunks::<8>();
    let mut sums = [0.0f32; 8];
    for (x, y) in a8.iter().zip(b8) {
        for i in 0..8 {
            sums[i] += x[i] * y[i];
        }
    }
    sums.iter().sum::<f32>() + a_rest.iter().zip(b_rest).map(|(x, y)| x * y).sum::<f32>()
}

/// An icon (BGRA premultiplied, `w` pixels wide) made smaller to `cell` pixels per cell.
fn shrink(icon: &[[f32; 4]], w: usize, from: usize, cell: usize) -> Vec<[f32; 4]> {
    let step = from as f32 / cell as f32;
    let (h, out_w) = (icon.len() / w, w / from * cell);
    let out_h = h / from * cell;
    (0..out_w * out_h)
        .map(|i| {
            let (x0, y0) = ((i % out_w) as f32 * step, (i / out_w) as f32 * step);
            let mut sum = [0.0; 4];
            for y in y0 as usize..((y0 + step).ceil() as usize).min(h) {
                for x in x0 as usize..((x0 + step).ceil() as usize).min(w) {
                    let wide = (x0 + step).min(x as f32 + 1.0) - x0.max(x as f32);
                    let high = (y0 + step).min(y as f32 + 1.0) - y0.max(y as f32);
                    for c in 0..4 {
                        sum[c] += icon[y * w + x][c] * wide * high / (step * step);
                    }
                }
            }
            sum
        })
        .collect()
}

fn shape(icon: &[[f32; 4]], masks: &[Vec<bool>; LOOKS.len()]) -> Shape {
    let over = |look: usize| {
        icon.iter().map(move |p| std::array::from_fn::<f32, 3, _>(|c| p[c] + LOOKS[look].under[c] * (1.0 - p[3] / 255.0)))
    };
    let faded = |look: usize| icon.iter().map(move |p| [greyed([p[0], p[1], p[2]]) + luma(LOOKS[look].under) * (1.0 - p[3] / 255.0)]);
    let colour = std::array::from_fn(|look| {
        let mut out = Vec::new();
        normalize(over(look), &masks[look], &mut out);
        out
    });
    let grey = std::array::from_fn(|look| {
        let mut out = Vec::new();
        normalize(faded(look), &masks[look], &mut out);
        out
    });
    Shape { colour, grey }
}

/// A picture as `ritual-icons.bin` has it: BGRA premultiplied, `cell` pixels per cell.
struct Packed {
    width: usize,
    height: usize,
    cell: usize,
    names: Vec<String>,
    pixels: Vec<[f32; 4]>,
}

fn unpack(file: &[u8]) -> Vec<Packed> {
    let mut data = Vec::new();
    flate2::read::ZlibDecoder::new(file).read_to_end(&mut data).expect("ritual-icons.bin is packed whole");
    let mut at = 4;
    (0..u32::from_le_bytes(data[..4].try_into().unwrap()))
        .map(|_| {
            let [width, height, cell, low, high] = data[at..at + 5].try_into().unwrap();
            let (width, height, cell) = (usize::from(width), usize::from(height), usize::from(cell));
            let names = at + 5..at + 5 + usize::from(u16::from_le_bytes([low, high]));
            let pixels = names.end..names.end + width * height * cell * cell * 4;
            at = pixels.end;
            Packed {
                width,
                height,
                cell,
                names: String::from_utf8_lossy(&data[names]).lines().map(str::to_owned).collect(),
                pixels: data[pixels].as_chunks::<4>().0.iter().map(|p| p.map(f32::from)).collect(),
            }
        })
        .collect()
}

fn read_icons(file: &[u8]) -> Vec<Size> {
    let mut sizes: Vec<Size> = Vec::new();
    for Packed { width, height, cell, names, pixels } in unpack(file) {
        let (icon, close_up, cell) =
            if cell == CLOSE_UP { (shrink(&pixels, width * cell, cell, EXACT_CELL), pixels, EXACT_CELL) } else { (pixels, Vec::new(), cell) };
        let found = sizes.iter().position(|s| (s.width, s.height) == (width, height)).unwrap_or_else(|| {
            sizes.push(Size {
                width,
                height,
                exact: cell,
                rough_masks: std::array::from_fn(|look| mask(width, height, ROUGH, LOOKS[look].deferred)),
                exact_masks: std::array::from_fn(|look| mask(width, height, cell, LOOKS[look].deferred)),
                icons: Vec::new(),
            });
            sizes.len() - 1
        });
        let size = &mut sizes[found];
        let rough = shape(&shrink(&icon, width * cell, cell, ROUGH), &size.rough_masks);
        size.icons.push(Icon { names, rough, exact: shape(&icon, &size.exact_masks), close_up });
    }
    sizes
}

/// The grid of the Ritual window in a picture of the whole game window; None when the window is not
/// open. Its size and height follow from the game's height, as all of the game's windows; across it moves with
/// the side panels that are open, so that is looked for: thirteen thin lines, lighter than the cells between them.
pub fn find_grid(picture: Picture) -> Option<Grid> {
    let cell = picture.height as f64 * RITUAL_CELL;
    let (across, down) = (cell * COLUMNS as f64, cell * ROWS as f64);
    let top = picture.height as f64 * RITUAL_TOP;
    let gap = (cell * 0.07).round().max(2.0) as usize;
    let slack = cell * 0.25;
    if cell < 12.0 || picture.width < across as usize + 2 * gap + 2 || top + down + slack + gap as f64 + 1.0 >= picture.height as f64 {
        return None;
    }
    // A column's share of points lighter than those beside them: near all along a line, few in anything else.
    let ridge = |line: f32, before: f32, after: f32| f32::from(line - before.max(after) >= RITUAL_LINE_CONTRAST);
    let rows: Vec<usize> = (0..ROWS * 8).map(|i| (top + (i as f64 + 0.5) * cell / 8.0) as usize).collect();
    let mut columns = vec![0.0f32; picture.width];
    for (x, sum) in columns.iter_mut().enumerate().take(picture.width - gap).skip(gap) {
        *sum = rows.iter().map(|&y| ridge(picture.grey(x, y), picture.grey(x - gap, y), picture.grey(x + gap, y))).sum::<f32>() / rows.len() as f32;
    }
    let (x, seen_x) = best_comb(&columns, 0.0, picture.width as f64 - across - 1.0, cell, COLUMNS + 1)?;
    let spots: Vec<usize> = (0..COLUMNS * 8).map(|i| (x + (i as f64 + 0.5) * cell / 8.0) as usize).collect();
    let mut lines = vec![0.0f32; picture.height];
    let (from, to) = ((top - slack) as usize, (top + down + slack) as usize + 2);
    for (y, sum) in lines.iter_mut().enumerate().take(to.min(picture.height - gap)).skip(from.max(gap)) {
        *sum = spots.iter().map(|&x| ridge(picture.grey(x, y), picture.grey(x, y - gap), picture.grey(x, y + gap))).sum::<f32>() / spots.len() as f32;
    }
    let (y, seen_y) = best_comb(&lines, top - slack, top + slack, cell, ROWS + 1)?;
    // The window's frame beside the grid can pass for a line of it, one cell off; the lines across end at the grid.
    let crossed = |column: f64| {
        let points = (0..=ROWS).flat_map(|line| (1..8).map(move |i| (line, i)));
        points
            .filter(|&(line, i)| {
                let at_x = (x + (column + f64::from(i) / 8.0) * cell) as usize;
                let at_y = (y + line as f64 * cell).round() as usize;
                at_x < picture.width
                    && (at_y - 1..=at_y + 1).any(|v| ridge(picture.grey(at_x, v), picture.grey(at_x, v - gap), picture.grey(at_x, v + gap)) > 0.0)
            })
            .count()
    };
    // The last column is all but always empty, so its lines show whole; so would one after it.
    let whole = (ROWS + 1) * 7 / 2;
    let x = if x + across + cell < picture.width as f64 && crossed(COLUMNS as f64) > whole {
        x + cell
    } else if x > cell && crossed(COLUMNS as f64 - 1.0) < whole / 2 {
        x - cell
    } else {
        x
    };
    // The stash has cells of the same size, with more rows of them above.
    let above = (y - cell).round() as usize;
    if lines_at(picture, x, cell, above, gap) >= RITUAL_LINE_SHARE {
        return None;
    }
    let enough = |seen: usize, of: usize| seen as f64 >= of as f64 * RITUAL_LINES_SEEN;
    (enough(seen_x, COLUMNS + 1) && enough(seen_y, ROWS + 1)).then_some(Grid { x, y, cell })
}

/// How much of a line there is along a row of the picture (or the one above or below it), over the grid's
/// width: the share of points lighter than those above and below.
fn lines_at(picture: Picture, x: f64, cell: f64, y: usize, gap: usize) -> f32 {
    let light = |x: usize, v: usize| picture.grey(x, v) - picture.grey(x, v - gap).max(picture.grey(x, v + gap)) >= RITUAL_LINE_CONTRAST;
    let share = |v: usize| {
        let spots = (0..COLUMNS * 8).map(|i| (x + (i as f64 + 0.5) * cell / 8.0) as usize);
        spots.filter(|&x| x < picture.width && light(x, v)).count() as f32 / (COLUMNS * 8) as f32
    };
    (y - 1..=y + 1).filter(|v| v + gap < picture.height).map(share).fold(0.0, f32::max)
}

/// How much of the grid's lines a picture of its place shows: some with the window open, all but none without it.
pub fn lines_seen(picture: Picture, grid: Grid) -> f32 {
    let gap = (grid.cell * 0.07).round().max(2.0) as usize;
    let inner = 1..ROWS;
    let count = inner.len() as f32;
    inner.map(|row| lines_at(picture, grid.x, grid.cell, (grid.y + row as f64 * grid.cell).round() as usize, gap)).sum::<f32>() / count
}

/// Where `teeth` lines, `step` apart, stand out best along `values`, and how many of them do.
fn best_comb(values: &[f32], from: f64, to: f64, step: f64, teeth: usize) -> Option<(f64, usize)> {
    let at = |start: f64, tooth: usize| {
        let place = (start + tooth as f64 * step).round() as usize;
        // A line may fall between two pixels.
        values[place.saturating_sub(1)..(place + 2).min(values.len())].iter().copied().fold(f32::MIN, f32::max)
    };
    let tries = ((to - from) * 2.0).max(0.0) as usize;
    let sums: Vec<f32> = (0..=tries).map(|i| (0..teeth).map(|t| at(from + i as f64 / 2.0, t)).sum()).collect();
    let best = sums.iter().copied().fold(f32::MIN, f32::max);
    // The middle of the places as good as the best one.
    let first = sums.iter().position(|&s| s >= best * 0.98)?;
    let last = first + sums[first..].iter().take_while(|&&s| s >= best * 0.98).count() - 1;
    let start = from + (first + last) as f64 / 4.0;
    Some((start, (0..teeth).filter(|&t| at(start, t) >= RITUAL_LINE_SHARE).count()))
}

/// The grid's part of the picture at `cell` pixels per cell, with `margin` pixels around: BGR.
struct Sheet {
    pixels: Vec<[f32; 3]>,
    width: usize,
    cell: usize,
    margin: usize,
}

impl Sheet {
    fn new(picture: Picture, grid: Grid, cell: usize) -> Sheet {
        let margin = SHIFT as usize * cell.div_ceil(EXACT_CELL);
        let (width, height) = (COLUMNS * cell + 2 * margin, ROWS * cell + 2 * margin);
        let step = grid.cell / cell as f64;
        let place = |start: f64, i: usize| start + (i as f64 - margin as f64) * step;
        let mut pixels = Vec::with_capacity(width * height);
        for row in 0..height {
            let y = place(grid.y, row);
            for column in 0..width {
                pixels.push(mean(picture, place(grid.x, column), y, step));
            }
        }
        Sheet { pixels, width, cell, margin }
    }

    /// The pixels of `width`×`height` cells from a cell on, moved by a few pixels.
    fn cells(&self, column: usize, row: usize, width: usize, height: usize, dx: isize, dy: isize) -> impl Iterator<Item = [f32; 3]> {
        let left = (column * self.cell + self.margin).wrapping_add_signed(dx);
        let top = (row * self.cell + self.margin).wrapping_add_signed(dy);
        (top..top + height * self.cell).flat_map(move |y| self.pixels[y * self.width + left..][..width * self.cell].iter().copied())
    }
}

/// The mean colour of a square of the picture, its edge pixels by their share; black outside of it.
fn mean(picture: Picture, x: f64, y: f64, side: f64) -> [f32; 3] {
    let mut sum = [0.0f64; 3];
    for v in y.floor().max(0.0) as usize..((y + side).ceil().max(0.0) as usize).min(picture.height) {
        let high = (y + side).min(v as f64 + 1.0) - y.max(v as f64);
        for u in x.floor().max(0.0) as usize..((x + side).ceil().max(0.0) as usize).min(picture.width) {
            let share = high * ((x + side).min(u as f64 + 1.0) - x.max(u as f64));
            let p = (v * picture.width + u) * 4;
            for c in 0..3 {
                sum[c] += f64::from(picture.pixels[p + c]) * share;
            }
        }
    }
    sum.map(|s| (s / (side * side)) as f32)
}

/// Whether something lies in the cell: an empty one is black with a faint ornament.
fn occupied(sheet: &Sheet, column: usize, row: usize) -> bool {
    let edge = sheet.cell / 8;
    let mut inside: Vec<[f32; 3]> = Vec::new();
    for (i, p) in sheet.cells(column, row, 1, 1, 0, 0).enumerate() {
        let (x, y) = (i % sheet.cell, i / sheet.cell);
        if x >= edge && y >= edge && x + edge < sheet.cell && y + edge < sheet.cell {
            inside.push(p);
        }
    }
    let middle = |c: usize| {
        let mut values: Vec<f32> = inside.iter().map(|p| p[c]).collect();
        *values.select_nth_unstable_by(inside.len() / 2, f32::total_cmp).1
    };
    let (blue, green, red) = (middle(0), middle(1), middle(2));
    let greys: Vec<f32> = inside.iter().map(|&p| luma(p)).collect();
    let mean = greys.iter().sum::<f32>() / greys.len() as f32;
    let spread = (greys.iter().map(|g| (g - mean).powi(2)).sum::<f32>() / greys.len() as f32).sqrt();
    blue - green > 6.0 || red - green > 15.0 || spread > 10.0
}

/// The best likeness of a place to each of `shapes`, over the looks, in colour or grey, and the given shifts.
fn likeness<'a>(
    sheet: &Sheet,
    place: (usize, usize),
    size: &Size,
    masks: &[Vec<bool>; LOOKS.len()],
    shift: isize,
    shapes: impl Iterator<Item = &'a Shape> + Clone,
) -> Vec<(f32, bool)> {
    let mut best = vec![(f32::MIN, false); shapes.clone().count()];
    let mut seen = Vec::new();
    for dy in -shift..=shift {
        for dx in -shift..=shift {
            for look in 0..LOOKS.len() {
                let cells = || sheet.cells(place.0, place.1, size.width, size.height, dx, dy);
                normalize(cells(), &masks[look], &mut seen);
                for (best, shape) in best.iter_mut().zip(shapes.clone()) {
                    let score = dot(&seen, &shape.colour[look]);
                    if score > best.0 {
                        *best = (score, false);
                    }
                }
                normalize(cells().map(|p| [luma(p)]), &masks[look], &mut seen);
                for (best, shape) in best.iter_mut().zip(shapes.clone()) {
                    // Greys alone say less: colour wins where both fit.
                    let score = dot(&seen, &shape.grey[look]) - 0.06;
                    if score > best.0 {
                        *best = (score, true);
                    }
                }
            }
        }
    }
    best
}

/// Which of the omens the greyed one in a cell is, and whether that is sure. Each icon is greyed as the game
/// would; how bright, contrasty or tinted the screen shows it does not matter, any smooth curve of the greys fits.
fn tell_apart(sheet: &Sheet, column: usize, row: usize, icons: &[&[[f32; 4]]]) -> (usize, bool) {
    let masks: Vec<Vec<bool>> = [false, true].map(|deferred| mask(1, 1, CLOSE_UP, deferred)).into();
    let mut scores = vec![[f32::MIN; GREYS.len()]; icons.len()];
    let shift = sheet.margin as isize;
    let mut seen = Vec::new();
    // How like each other the two likeliest are: a lead counts by how much they could differ at all.
    let mut alike = vec![vec![[0.0f32; GREYS.len()]; icons.len()]; icons.len()];
    for mask in &masks {
        let curves: Vec<[[Vec<f32>; 2]; GREYS.len()]> = icons
            .iter()
            .map(|icon| GREYS.map(|grey| curve(icon.iter().map(|p| grey([p[0], p[1], p[2]]) + luma(LOOKS[0].under) * (1.0 - p[3] / 255.0)), mask)))
            .collect();
        for (a, b, grey) in (0..icons.len()).flat_map(|a| (0..icons.len()).flat_map(move |b| (0..GREYS.len()).map(move |grey| (a, b, grey)))) {
            alike[a][b][grey] = dot(&curves[a][grey][0], &curves[b][grey][0]);
        }
        for (dx, dy) in (-shift..=shift).flat_map(|dy| (-shift..=shift).map(move |dx| (dx, dy))) {
            normalize(sheet.cells(column, row, 1, 1, dx, dy).map(|p| [luma(p)]), mask, &mut seen);
            for (scores, curves) in scores.iter_mut().zip(&curves) {
                for (score, [line, bend]) in scores.iter_mut().zip(curves) {
                    let along = dot(&seen, line);
                    // An inverted picture is no match.
                    if along > 0.0 {
                        *score = score.max(along.hypot(dot(&seen, bend)));
                    }
                }
            }
        }
    }
    let best = |grey: usize| (0..icons.len()).max_by(|&a, &b| scores[a][grey].total_cmp(&scores[b][grey])).unwrap();
    let first = best(0);
    let sure = (0..GREYS.len()).all(|grey| {
        (0..icons.len()).filter(|&i| i != first).all(|i| scores[first][grey] - scores[i][grey] > RITUAL_SURE_LEAD * (1.0 - alike[first][i][grey]))
    });
    (first, sure)
}

/// The greys and their squares, made independent of each other: together they fit any gently bent curve of the greys.
fn curve(greys: impl Iterator<Item = f32>, mask: &[bool]) -> [Vec<f32>; 2] {
    let (mut line, mut bend) = (Vec::new(), Vec::new());
    normalize(greys.map(|g| [g]), mask, &mut line);
    let whole = vec![true; line.len()];
    normalize(line.iter().map(|v| [v * v * line.len() as f32]), &whole, &mut bend);
    let common = dot(&line, &bend);
    let rest: Vec<[f32; 1]> = bend.iter().zip(&line).map(|(b, l)| [b - common * l]).collect();
    normalize(rest.into_iter(), &whole, &mut bend);
    [line, bend]
}

/// The likeliest item of one size at one place.
fn best_of_size(rough: &Sheet, exact: &Sheet, close_up: &LazyLock<Sheet, impl FnOnce() -> Sheet>, column: usize, row: usize, size: &Size) -> Option<Found> {
    let scores = likeness(rough, (column, row), size, &size.rough_masks, 1, size.icons.iter().map(|i| &i.rough));
    let mut order: Vec<usize> = (0..scores.len()).collect();
    order.sort_by(|&a, &b| scores[b].0.total_cmp(&scores[a].0));
    order.truncate(ROUGH_KEPT);
    if scores[order[0]].0 < RITUAL_MIN_SCORE - 0.2 {
        return None;
    }
    let scores = likeness(exact, (column, row), size, &size.exact_masks, SHIFT, order.iter().map(|&i| &size.icons[i].exact));
    let mut found: Vec<((f32, bool), usize)> = scores.into_iter().zip(order).collect();
    found.sort_by(|a, b| b.0.0.total_cmp(&a.0.0));
    let ((score, grey), first) = found[0];
    let least = if size.width * size.height == 1 { RITUAL_MIN_SCORE_CELL } else { RITUAL_MIN_SCORE };
    let close = if grey { RITUAL_CLOSE_CALL_GREY } else { RITUAL_CLOSE_CALL };
    if score < least {
        return None;
    }
    let mut like: Vec<usize> = found[1..].iter().filter(|f| f.0.0 > score - close).map(|f| f.1).collect();
    let mut first = first;
    if grey && !like.is_empty() {
        let all: Vec<usize> = [first].into_iter().chain(like.iter().copied()).filter(|&i| !size.icons[i].close_up.is_empty()).collect();
        if all.len() > like.len() {
            let (best, sure) = tell_apart(close_up, column, row, &all.iter().map(|&i| size.icons[i].close_up.as_slice()).collect::<Vec<_>>());
            first = all[best];
            like = if sure { Vec::new() } else { all.into_iter().filter(|&i| i != first).collect() };
        }
    }
    Some(Found {
        column,
        row,
        width: size.width,
        height: size.height,
        names: size.icons[first].names.clone(),
        others: like.into_iter().flat_map(|i| size.icons[i].names.clone()).collect(),
        score,
    })
}

/// The items in the grid, from the top left; those not recognized come without names.
pub fn read_items(picture: Picture, grid: Grid) -> Vec<Found> {
    let sizes = &*SIZES;
    let mut cells: Vec<usize> = sizes.iter().map(|s| s.exact).chain([ROUGH]).collect();
    cells.sort_unstable();
    cells.dedup();
    let sheets: Vec<Sheet> = std::thread::scope(|scope| {
        let jobs: Vec<_> = cells.iter().map(|&cell| scope.spawn(move || Sheet::new(picture, grid, cell))).collect();
        jobs.into_iter().map(|job| job.join().unwrap()).collect()
    });
    let sheet = |cell: usize| sheets.iter().find(|s| s.cell == cell).unwrap();
    let close_up = LazyLock::new(|| Sheet::new(picture, grid, CLOSE_UP));
    let full: Vec<bool> = (0..ROWS * COLUMNS).map(|i| occupied(sheet(EXACT_CELL), i % COLUMNS, i / COLUMNS)).collect();
    let mut tries = Vec::new();
    for (i, size) in (0..ROWS * COLUMNS).flat_map(|i| sizes.iter().map(move |size| (i, size))) {
        let (column, row) = (i % COLUMNS, i / COLUMNS);
        if column + size.width > COLUMNS || row + size.height > ROWS {
            continue;
        }
        let taken = (0..size.width * size.height).filter(|c| full[(row + c / size.width) * COLUMNS + column + c % size.width]).count();
        // A cell under the dark part of a large item may look empty.
        if taken * 2 >= size.width * size.height && taken > 0 {
            tries.push((column, row, size));
        }
    }
    let next = std::sync::atomic::AtomicUsize::new(0);
    let threads = std::thread::available_parallelism().map_or(2, |n| n.get().div_ceil(2)).clamp(1, 6);
    let mut found: Vec<Found> = std::thread::scope(|scope| {
        let work = || {
            let mut own = Vec::new();
            while let Some(&(column, row, size)) = tries.get(next.fetch_add(1, std::sync::atomic::Ordering::Relaxed)) {
                own.extend(best_of_size(sheet(ROUGH), sheet(size.exact), &close_up, column, row, size));
            }
            own
        };
        let jobs: Vec<_> = (0..threads).map(|_| scope.spawn(work)).collect();
        jobs.into_iter().flat_map(|job| job.join().unwrap()).collect()
    });
    // The surest first, a larger item before a part of it that looks like a smaller one.
    let weight = |f: &Found| f.score + 0.03 * ((f.width * f.height) as f32).sqrt();
    found.sort_by(|a, b| weight(b).total_cmp(&weight(a)));
    let mut used = vec![false; ROWS * COLUMNS];
    found.retain(|f| {
        let cells = || (0..f.width * f.height).map(|c| (f.row + c / f.width) * COLUMNS + f.column + c % f.width);
        let free = !cells().any(|c| used[c]);
        if free {
            cells().for_each(|c| used[c] = true);
        }
        free
    });
    found.extend(unknown(&full, &mut used));
    found.sort_by_key(|f| (f.row, f.column));
    found
}

/// Cells with something that was not recognized; those that touch are taken for one item.
fn unknown(full: &[bool], used: &mut [bool]) -> Vec<Found> {
    let mut out = Vec::new();
    for start in 0..full.len() {
        if !full[start] || used[start] {
            continue;
        }
        let (mut left, mut right, mut top, mut bottom) = (COLUMNS, 0, ROWS, 0);
        let mut open = vec![start];
        used[start] = true;
        while let Some(at) = open.pop() {
            let (x, y) = (at % COLUMNS, at / COLUMNS);
            (left, right, top, bottom) = (left.min(x), right.max(x), top.min(y), bottom.max(y));
            let near = [(x > 0).then(|| at - 1), (x + 1 < COLUMNS).then_some(at + 1), at.checked_sub(COLUMNS), Some(at + COLUMNS)];
            for next in near.into_iter().flatten() {
                if next < full.len() && full[next] && !used[next] {
                    used[next] = true;
                    open.push(next);
                }
            }
        }
        out.push(Found { column: left, row: top, width: right + 1 - left, height: bottom + 1 - top, names: Vec::new(), others: Vec::new(), score: 0.0 });
    }
    out
}

#[cfg(test)]
pub mod tests {
    use super::*;

    /// A drawn game window with the Ritual window open: what stands where is known.
    pub struct Scene {
        pub pixels: Vec<u8>,
        pub width: usize,
        pub height: usize,
        pub grid: Grid,
    }

    #[derive(Clone, Copy, PartialEq)]
    pub enum Paint {
        Plain,
        Unusable,
        Deferred,
        /// Greyed by one of `GREYS`.
        Grey(usize),
    }

    impl Scene {
        /// A busy scene, no window.
        pub fn bare(width: usize, height: usize, left: f64) -> Scene {
            let mut noise = 7u32;
            let pixels = (0..width * height)
                .flat_map(|i| {
                    noise = noise.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                    let light = ((i % width / 37 + i / width / 23) % 5 * 22) as u8 + (noise >> 28) as u8;
                    [light / 2, light, light, 255]
                })
                .collect();
            Scene { pixels, width, height, grid: Grid { x: left, y: height as f64 * RITUAL_TOP, cell: height as f64 * RITUAL_CELL } }
        }

        pub fn open(width: usize, height: usize, left: f64) -> Scene {
            let mut scene = Scene::bare(width, height, left);
            scene.lattice(0, ROWS);
            scene
        }

        /// Cells and their lines from the row `from` on, counted from the grid's top.
        fn lattice(&mut self, from: isize, rows: usize) {
            let Grid { x, y, cell } = self.grid;
            let top = y + from as f64 * cell;
            for v in (top as usize).saturating_sub(8)..(top + rows as f64 * cell) as usize + 8 {
                for u in (x as usize).saturating_sub(8)..(x + COLUMNS as f64 * cell) as usize + 8 {
                    let near = |at: f64, cells: usize| {
                        let place = at / cell;
                        (0.0..=cells as f64 + 0.02).contains(&(place + 0.01)) && (place - place.round()).abs() * cell <= 0.5
                    };
                    let line = near(u as f64 - x, COLUMNS) || near(v as f64 - top, rows);
                    self.set(u, v, if line { [34.0, 36.0, 40.0] } else { [8.0, 8.0, 9.0] });
                }
            }
        }

        fn set(&mut self, x: usize, y: usize, colour: [f32; 3]) {
            let at = (y * self.width + x) * 4;
            for c in 0..3 {
                self.pixels[at + c] = colour[c].round().clamp(0.0, 255.0) as u8;
            }
        }

        /// `show`: what the screen makes of each value.
        fn put(&mut self, icon: &Packed, column: usize, row: usize, paint: Paint, show: impl Fn(f32) -> f32) {
            let Grid { x, y, cell } = self.grid;
            let (left, top) = (x + column as f64 * cell, y + row as f64 * cell);
            let (wide, high) = (icon.width as f64 * cell, icon.height as f64 * cell);
            for v in top as usize + 2..(top + high) as usize - 1 {
                for u in left as usize + 2..(left + wide) as usize - 1 {
                    let (a, b) = (u as f64 + 0.5 - left, v as f64 + 0.5 - top);
                    let per = icon.cell as f64 / cell;
                    let p = icon.at(a * per, b * per);
                    let under = if paint == Paint::Unusable { LOOKS[1].under } else { LOOKS[0].under };
                    let ink = [p[0], p[1], p[2]];
                    let ink = if let Paint::Grey(how) = paint { [GREYS[how](ink) * 0.62; 3] } else { ink };
                    let mut colour: [f32; 3] = std::array::from_fn(|c| show(ink[c] + under[c] * (1.0 - p[3] / 255.0)));
                    if paint == Paint::Deferred {
                        let edge = a.min(b).min(wide - a).min(high - b) < cell * 0.07;
                        let seal = (wide - a - cell * 0.22).hypot(high - b - cell * 0.22) < cell * 0.2;
                        if edge || seal {
                            colour = [60.0, 150.0, 200.0];
                        }
                    }
                    self.set(u, v, colour);
                }
            }
        }

        pub fn picture(&self) -> Picture<'_> {
            Picture { pixels: &self.pixels, width: self.width, height: self.height }
        }

        fn read(&self) -> Vec<Found> {
            read_items(self.picture(), find_grid(self.picture()).expect("the window is open"))
        }

        /// An item by its name, for the tests of the reader.
        pub fn item(&mut self, name: &str, column: usize, row: usize) {
            let icons = icons();
            self.put(find(&icons, name), column, row, Paint::Plain, |v| v);
        }
    }

    impl Packed {
        /// The picture between its pixels.
        fn at(&self, x: f64, y: f64) -> [f32; 4] {
            let (w, h) = (self.width * self.cell, self.height * self.cell);
            let (x, y) = ((x - 0.5).clamp(0.0, w as f64 - 1.001), (y - 0.5).clamp(0.0, h as f64 - 1.001));
            let (u, v) = (x as usize, y as usize);
            let (a, b) = ((x - u as f64) as f32, (y - v as f64) as f32);
            let p = |u: usize, v: usize, c: usize| self.pixels[v * w + u][c];
            std::array::from_fn(|c| (p(u, v, c) * (1.0 - a) + p(u + 1, v, c) * a) * (1.0 - b) + (p(u, v + 1, c) * (1.0 - a) + p(u + 1, v + 1, c) * a) * b)
        }
    }

    fn icons() -> Vec<Packed> {
        unpack(include_bytes!("ritual-icons.bin"))
    }

    fn find<'a>(icons: &'a [Packed], name: &str) -> &'a Packed {
        icons.iter().find(|i| i.names.iter().any(|n| n == name)).unwrap_or_else(|| panic!("no picture of {name}"))
    }

    fn at(found: &[Found], column: usize, row: usize) -> &Found {
        found.iter().find(|f| (f.column, f.row) == (column, row)).unwrap_or_else(|| panic!("nothing at {column}, {row}"))
    }

    #[test]
    fn finds_the_grid_wherever_the_window_stands() {
        for (width, height, left) in [(1920, 1080, 210.0), (2560, 1440, 640.5), (1280, 720, 3.0), (3440, 1440, 1700.0), (3840, 2160, 903.3)] {
            let scene = Scene::open(width, height, left);
            let grid = find_grid(scene.picture()).unwrap_or_else(|| panic!("{width}x{height}"));
            assert!((grid.x - scene.grid.x).abs() <= 1.5 && (grid.y - scene.grid.y).abs() <= 1.5, "{width}x{height}: {grid:?}, not {:?}", scene.grid);
        }
    }

    #[test]
    fn no_grid_without_the_window() {
        assert_eq!(find_grid(Scene::bare(1920, 1080, 210.0).picture()), None);
        let black = vec![0; 1920 * 1080 * 4];
        assert_eq!(find_grid(Picture { pixels: &black, width: 1920, height: 1080 }), None);
        // The stash: cells of the same size, two rows more above.
        let mut stash = Scene::bare(1920, 1080, 20.0);
        stash.lattice(-2, ROWS + 2);
        assert_eq!(find_grid(stash.picture()), None);
        assert_eq!(find_grid(Picture { pixels: &[], width: 0, height: 0 }), None);
    }

    #[test]
    fn names_items_however_they_are_drawn() {
        let icons = icons();
        let belt = find(&icons, "UNIQUE::Mageblood");
        let mut scene = Scene::open(1920, 1080, 210.4);
        let paints = [Paint::Plain, Paint::Unusable, Paint::Deferred, Paint::Grey(0), Paint::Grey(1), Paint::Grey(2)];
        for (row, paint) in paints.into_iter().enumerate() {
            scene.put(belt, 0, row, paint, |v| v);
        }
        let others: Vec<&Packed> = icons.iter().filter(|i| i.width == 2 && i.height == 2).step_by(40).take(5).collect();
        for (i, icon) in others.iter().enumerate() {
            scene.put(icon, 2 + i * 2, 1, [Paint::Plain, Paint::Grey(0)][i % 2], |v| v);
        }
        let found = scene.read();
        for row in 0..paints.len() {
            assert_eq!(at(&found, 0, row).names, belt.names, "row {row}");
        }
        for (i, icon) in others.iter().enumerate() {
            assert_eq!(at(&found, 2 + i * 2, 1).names, icon.names);
        }
        assert_eq!(found.len(), paints.len() + others.len());
    }

    #[test]
    fn every_omen_names_itself() {
        let icons = icons();
        let omens: Vec<&Packed> = icons.iter().filter(|i| i.names[0].starts_with("ITEM::Omen of ")).collect();
        assert!(omens.len() > 30);
        let mut scene = Scene::open(1920, 1080, 210.4);
        for (i, omen) in omens.iter().enumerate() {
            scene.put(omen, i % COLUMNS, i / COLUMNS, if i % 3 == 2 { Paint::Deferred } else { Paint::Plain }, |v| v);
        }
        let found = scene.read();
        for (i, omen) in omens.iter().enumerate() {
            let one = at(&found, i % COLUMNS, i / COLUMNS);
            assert_eq!((&one.names, one.others.as_slice()), (&omen.names, &[][..]));
        }
    }

    /// Greyed, some omens are all but the same: a wrong name comes with a doubt, but for a few. Whatever the screen's gamma.
    #[test]
    fn a_grey_omen_is_right_or_in_doubt() {
        let icons = icons();
        let omens: Vec<&Packed> = icons.iter().filter(|i| i.names[0].starts_with("ITEM::Omen of ")).collect();
        for (how, gamma) in [(0, 1.0), (1, 0.85), (2, 1.2)] {
            let mut scene = Scene::open(1920, 1080, 210.4);
            for (i, omen) in omens.iter().enumerate() {
                scene.put(omen, i % COLUMNS, i / COLUMNS, Paint::Grey(how), |v| 255.0 * (v / 255.0).powf(gamma));
            }
            let found = scene.read();
            let (mut sure, mut wrong) = (0, 0);
            for (i, omen) in omens.iter().enumerate() {
                let one = at(&found, i % COLUMNS, i / COLUMNS);
                let right = one.names == omen.names;
                sure += usize::from(right && one.others.is_empty());
                wrong += usize::from(!right && !one.others.contains(&omen.names[0]));
            }
            assert!(sure >= 30 && wrong <= 2, "grey {how}: {sure} right for sure and {wrong} wrong of {}", omens.len());
        }
    }

    #[test]
    fn an_unknown_item_has_no_name() {
        let mut scene = Scene::open(1920, 1080, 210.4);
        let stripes = Packed {
            width: 1,
            height: 2,
            cell: 24,
            names: Vec::new(),
            pixels: (0..24 * 48).map(|i| if (i % 24 + i / 24) % 12 < 6 { [20.0, 220.0, 40.0, 255.0] } else { [200.0, 30.0, 90.0, 255.0] }).collect(),
        };
        scene.put(&stripes, 4, 3, Paint::Plain, |v| v);
        let found = scene.read();
        assert_eq!(found.len(), 1);
        assert_eq!((found[0].column, found[0].row, found[0].width, found[0].height), (4, 3, 1, 2));
        assert!(found[0].names.is_empty() && found[0].others.is_empty());
    }
}
