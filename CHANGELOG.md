# Changelog

## 0.3.0

- DJI: the console in the look of DJI's own menus (two panels, a yellow focus ring, green switches,
  icon-over-label tabs, values with up/down arrows, a humanist font); DJI's menus keep their own
  colors. Needs SDK 1.10.0 and `core.settings` 1.10.0, which also give the list room for a 17th theme.
- A theme's layout and controls go to `<run>/ui/style_ext`, installed before the palette file; a
  console without `tg_style_ext` still reads the palette file.
