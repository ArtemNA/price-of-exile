//! How many an item of the Ritual window stacks: the number in its cell's top left corner (PoE 1 shows one on
//! every stack). The game always draws it there in the same letters, so each digit is compared with its picture.

use super::{COLUMNS, Sheet, dot, luma, normalize};
use crate::constants::{RITUAL_DIGIT_AFTER_1, RITUAL_DIGIT_DOUBT, RITUAL_DIGIT_FIRST, RITUAL_DIGIT_NEXT, RITUAL_DIGIT_NONE};

/// A digit as the game draws it at 48 pixels per cell, 0 (dark) to 9 (light), and how far on the next one starts.
struct Digit {
    step: usize,
    rows: [&'static str; 13],
}

#[rustfmt::skip]
const DIGITS: [Digit; 10] = [
    Digit { step: 9, rows: ["10000121100", "21002355311", "41025788853", "52158646984", "52487324796", "52586343597", "42696444487", "53696443487", "53696343486", "64698423685", "64589744763", "64468877632", "33444554333"] },
    Digit { step: 5, rows: ["0001100", "0134310", "1478731", "1479831", "1148831", "0137831", "0137831", "0137842", "0137842", "0137842", "0137842", "1125632", "1112222"] },
    Digit { step: 8, rows: ["0001211000", "0135553101", "1377787411", "1465479621", "1232269731", "1111269631", "1101378522", "1112586322", "1114763222", "1247753332", "1379876532", "1367777632", "1123344333"] },
    Digit { step: 7, rows: ["001121000", "123454310", "136667631", "135447851", "122136851", "101147631", "111268632", "111147862", "111126973", "101126973", "101137963", "123467742", "124676422"] },
    Digit { step: 9, rows: ["00000111000", "00011342100", "00013664111", "00125874111", "11146884111", "11246774111", "12455674111", "13555674111", "25776786311", "25777897421", "13445786211", "12223675212", "11112465222"] },
    Digit { step: 7, rows: ["011222211", "025677531", "148877521", "147532211", "157532111", "147776311", "023479731", "011249951", "111138951", "110138852", "011359731", "124577422", "135654212"] },
    Digit { step: 8, rows: ["0013556642", "0025753332", "0147632111", "0258632210", "1378655531", "1379655774", "1389423796", "0378412796", "0269512795", "0158633674", "0136765642", "0013565421", "0001233222"] },
    Digit { step: 7, rows: ["111111111", "111111111", "117888861", "115788971", "111146851", "111117811", "111148611", "111158411", "111177111", "111585111", "111771111", "115851111", "116711111"] },
    Digit { step: 8, rows: ["0002455420", "0025655751", "0037622762", "0038744652", "1026886520", "3003898520", "3014778852", "1036535873", "0047313783", "2037423773", "4037655741", "3013565410", "1000122100"] },
    Digit { step: 8, rows: ["0001243111", "1014676422", "2147878753", "2378646885", "3488534797", "4588544797", "4489645797", "4468867897", "4346777897", "4333446886", "3333347886", "2356668876", "2357787666"] },
];
/// Where the first one stands.
const LEFT: isize = 4;
const TOP: isize = 4;
/// No stack of the window has more.
const MOST: usize = 4;

/// The number in a cell of the sheet (48 pixels per cell): None when there is none, 0 when it cannot be read for sure.
pub fn read(sheet: &Sheet, column: usize, row: usize) -> Option<u32> {
    let shapes: Vec<Vec<f32>> = DIGITS
        .iter()
        .map(|digit| {
            let mut shape = Vec::new();
            let levels: Vec<[f32; 1]> = digit.rows.iter().flat_map(|row| row.bytes().map(|b| [f32::from(b - b'0')])).collect();
            normalize(levels.iter().copied(), &vec![true; levels.len()], &mut shape);
            shape
        })
        .collect();
    let corner = |at: usize| (at * sheet.cell + sheet.margin) as isize;
    let (left, top) = (corner(column), corner(row));
    let end = corner(COLUMNS.min(column + 1));
    let mut seen = Vec::new();
    let mut number = 0;
    let mut x = LEFT;
    for place in 0..MOST {
        let mut best = (f32::MIN, 0, 0);
        for (value, (digit, shape)) in DIGITS.iter().zip(&shapes).enumerate() {
            let width = digit.rows[0].len() as isize;
            for (dx, dy) in (-1..=2).flat_map(|dx| (-1..=1).map(move |dy| (dx, dy))) {
                let (from, over) = (left + x + dx, top + TOP + dy);
                if from + width > end {
                    continue;
                }
                let greys = (over..over + 13).flat_map(|y| (from..from + width).map(move |x| (x, y)));
                normalize(greys.map(|(x, y)| [luma(sheet.pixels[y as usize * sheet.width + x as usize])]), &vec![true; shape.len()], &mut seen);
                let score = dot(&seen, shape);
                if score > best.0 {
                    best = (score, value, x + dx + digit.step as isize);
                }
            }
        }
        if best.0 < if place == 0 { RITUAL_DIGIT_FIRST } else { RITUAL_DIGIT_NEXT } {
            // Another digit that shows badly must not make 38 of them 3. After a 1 it takes less: most numbers of
            // two digits begin with it.
            let unsure = best.0 > if number == 1 { RITUAL_DIGIT_AFTER_1 } else { RITUAL_DIGIT_DOUBT };
            return match place {
                0 => (best.0 >= RITUAL_DIGIT_NONE).then_some(0),
                _ => Some(if unsure { 0 } else { number }),
            };
        }
        number = number * 10 + best.1 as u32;
        x = best.2;
    }
    Some(number)
}

#[cfg(test)]
pub mod tests {
    use super::*;

    /// A number as the game draws it in a cell this large: down, across, how much of the white covers the pixel.
    pub fn drawn(number: u32, cell: f64) -> Vec<(usize, usize, f32)> {
        let per = 48.0 / cell;
        let mut out = Vec::new();
        let mut start = LEFT as f64;
        for digit in number.to_string().bytes().map(|b| &DIGITS[usize::from(b - b'0')]) {
            let width = digit.rows[0].len();
            let level = |row: isize, column: isize| f64::from(digit.rows[row.clamp(0, 12) as usize].as_bytes()[column.clamp(0, width as isize - 1) as usize] - b'0');
            for v in (TOP as f64 / per).ceil() as usize..((TOP as f64 + 13.0) / per) as usize {
                for u in (start / per).ceil() as usize..((start + width as f64) / per) as usize {
                    let (y, x) = ((v as f64 + 0.5) * per - TOP as f64 - 0.5, (u as f64 + 0.5) * per - start - 0.5);
                    let (row, column) = (y.floor(), x.floor());
                    let (b, a) = (y - row, x - column);
                    let (row, column) = (row as isize, column as isize);
                    let above = level(row, column) * (1.0 - a) + level(row, column + 1) * a;
                    let below = level(row + 1, column) * (1.0 - a) + level(row + 1, column + 1) * a;
                    out.push((v, u, ((above * (1.0 - b) + below * b - 2.0) / 7.0).max(0.0) as f32));
                }
            }
            start += digit.step as f64;
        }
        out
    }
}
