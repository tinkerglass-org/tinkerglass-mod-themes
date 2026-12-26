/* SPDX-License-Identifier: AGPL-3.0-or-later */
#include <string.h>
#include "tgc.h"

/* Exits 0 when the platform's config reader gives the saved palette argv[1] back as it is. */
int main(int argc, char **argv) {
    char value[TGC_CFG_VALUE];
    if (argc < 2 || tgc_cfg_get("themes", "palette", value, sizeof value) < 0) return 2;
    return strcmp(value, argv[1]) != 0;
}
