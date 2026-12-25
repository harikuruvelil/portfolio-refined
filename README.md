# Portfolio, CD player

https://harikuruvelil.github.io/portfolio-refined/

A CD player that comes apart as you scroll. Each part inside it stands for a project: the motor that spins the disc is the brushless motor, the lens that holds its focus is the ball-tracking loop, and so on.

Plain HTML, CSS and JavaScript with no build step.

- `index.html` and `projects/`: the pages
- `styles.css`: all styling; the project colours are at the top. The teardown is `position: sticky`, with no script moving it
- `player.js`: the music, the project figures, the mixer and the speaker
- `flow.js`: the power-flow figure on its project page; its data is at the top
- `assets/cd-*.webp`, `part-*.webp`, `driver.webp`, `cone.webp`, `button.webp`: rendered in Blender. The disc's colours are a computed diffraction pattern
- `assets/music/`: an original loop in four parts, mixed in the browser
