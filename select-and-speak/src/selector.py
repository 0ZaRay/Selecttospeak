import curses
from typing import Tuple

class TextSelector:
    def __init__(self, text: str):
        self.lines = text.splitlines()
        self.start = None  # (y, x)
        self.end = None    # (y, x)
    
    def run(self) -> Tuple[Tuple[int,int], Tuple[int,int]]:
        """
        Launch curses UI, let user move cursor with arrows,
        press SPACE to mark start, SPACE again to mark end,
        then ENTER to confirm.
        Returns ((sy, sx), (ey, ex)).
        """
        return curses.wrapper(self._curses_main)

    def _curses_main(self, stdscr):
        curses.curs_set(1)
        maxy, maxx = stdscr.getmaxyx()
        for idx, line in enumerate(self.lines):
            stdscr.addstr(idx, 0, line)
        y, x = 0, 0
        while True:
            stdscr.move(y, x)
            key = stdscr.getch()
            if key in (curses.KEY_DOWN, ord('j')) and y+1 < len(self.lines):
                y += 1; x = min(x, len(self.lines[y]))
            elif key in (curses.KEY_UP, ord('k')) and y>0:
                y -= 1; x = min(x, len(self.lines[y]))
            elif key in (curses.KEY_LEFT, ord('h')) and x>0:
                x -= 1
            elif key in (curses.KEY_RIGHT, ord('l')) and x < len(self.lines[y]):
                x += 1
            elif key == ord(' '):  # mark start/end
                if self.start is None:
                    self.start = (y, x)
                else:
                    self.end = (y, x)
            elif key in (curses.KEY_ENTER, 10, 13) and self.start and self.end:
                return self.start, self.end
            # redraw selection highlight
            stdscr.clear()
            for i, line in enumerate(self.lines):
                stdscr.addstr(i, 0, line)
            if self.start and self.end:
                sy, sx = self.start; ey, ex = self.end
                if (sy, sx) > (ey, ex):
                    sy, sx, ey, ex = ey, ex, sy, sx
                for row in range(sy, ey+1):
                    start_x = sx if row == sy else 0
                    end_x   = ex if row == ey else len(self.lines[row])
                    stdscr.chgat(row, start_x, end_x - start_x, curses.A_REVERSE)
