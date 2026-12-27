# Third-party code

The library uses Blood's `math` package, and every build contains parts of the Blood standard library and runtime. All of it comes from <https://github.com/anomalyco/blood>, under this licence:

    MIT License

    Copyright (c) 2026 Anomaly

    Permission is hereby granted, free of charge, to any person obtaining a copy
    of this software and associated documentation files (the "Software"), to deal
    in the Software without restriction, including without limitation the rights
    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in all
    copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
    SOFTWARE.

Small algorithms were written here from their published descriptions, with their published constants: Mulberry32 by Tommy Ettinger (public domain) for the random generator, and a 32-bit integer mix in the style of Chris Wellons' hash-prospector (public domain) for the check match's flight plan. FNV-1a by Glenn Fowler, Landon Curt Noll and Kiem-Phong Vo (public domain) hashes arena data and events.

The flight and combat rules, the class numbers, the sample arena in `js/ring-arena.mjs` and the types in `js/sim.d.mts` come from Voidstrike, a game by the author of this library, who publishes them here under the MIT licence.
