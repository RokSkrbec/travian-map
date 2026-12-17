# TravAtlas data

Daily map data of every running Travian: Legends game world, for [TravAtlas](https://github.com/RokSkrbec/travian-map).
Built from each world's public `map.sql` by `build/travatlas_data.py` in the app repo. Only the last 30 days are kept.

Not affiliated with Travian Games.

- `servers.json`: worlds, their dates and sizes
- `<world>/latest.json`: newest full snapshot
- `<world>/days/YYYY-MM-DD.json`: slim daily snapshots (tile, player, population)
