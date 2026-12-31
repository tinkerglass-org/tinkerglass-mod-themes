/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* What a settings file gives on the screen, through the platform's own settings code (tgc.c) under $TG_ROOT:
 * the console's published palette and the palette DJI's menus are colored with, once as the start reads them
 * and once as a change does. Built with this tree's themes.c and, with -DBEFORE=<its function for the menus'
 * palette>, with a released one. */
#define _GNU_SOURCE
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "tgc.h"
#include THEMES_C

static int cfg(const char *mod, const char *key, char *out, int n) {
    return tgc_cfg_get(mod ? mod : "themes", key, out, (size_t)n);
}

static int path(int kind, const char *mod, char *out, int n) {
    if (kind == TG_PATH_KIND_CONFIG) {
        tgc_cfg_path(mod ? mod : "themes", out, (size_t)n);
        return (int)strlen(out);
    }
    const char *dir = kind == TG_PATH_KIND_RUN ? "run" : "data";
    return snprintf(out, (size_t)n, "%s/%s/%s", getenv("TG_ROOT"), dir, mod ? mod : "themes");
}

static void say(char level, const char *component, const char *fmt, ...) {
    va_list ap;
    va_start(ap, fmt);
    fprintf(stderr, "%c %s: ", level, component);
    vfprintf(stderr, fmt, ap);
    fputc('\n', stderr);
    va_end(ap);
}

static const tg_host host = { .mod_id = "themes", .cfg_get = cfg, .path = path, .log = say };

static void show(const char *when, int fallback) {
    theme_choice c = {0};
    if (read_choice(&host, &c, fallback) < 0) {
        printf("%s unreadable\n", when);
        return;
    }
    publish_choice(&host, &c);
#ifdef BEFORE
    const tg_palette *menus = !strcmp(THEME_NAMES[c.index], "Custom") ? &c.custom : BEFORE(THEME_NAMES[c.index]);
#else
    const tg_palette *menus = stock_palette(&c, &c.custom);
#endif
    char p[600];
    unsigned char file[sizeof(tg_style_file)];
    path(TG_PATH_KIND_RUN, "ui", p, sizeof p);
    strcat(p, "/palette");
    FILE *f = fopen(p, "rb");
    size_t n = f ? fread(file, 1, sizeof file, f) : 0;
    if (f) fclose(f);
    printf("%s console ", when);
    for (size_t i = 0; i < n; i++) printf("%02x", file[i]);
    printf("%s menus ", n ? "" : "own");
    for (int i = 0; menus && i < TG_THEME_ROLES_COUNT; i++) printf("%08x", menus->color[i]);
    printf("%s\n", menus ? "" : "own");
}

int main(void) {
    show("start", 1);
    show("change", 0);
    return 0;
}
