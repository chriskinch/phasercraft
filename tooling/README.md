# External review tooling

These scripts run outside the feature repository. They retain the original workspace paths for reproducibility. Dependencies come from the matching repository node_modules; Node 24 can import the pure TypeScript compositor and PNG encoder directly.

- fireball-frames.cjs: fit approved faces into the exact Fireball template.
- verify-fireball-frame.cjs: independently compare every non-face pixel and frame dimensions to Fireball.
- pc697-integrate.mjs: preserve legacy packed RGBA, append 21 30×32 frames in 32px slots, update both TPS lists.
- pc697-verify.mjs: compare legacy metadata/pixels, source/frame pixels, dimensions, names/bounds/TPS, unchanged live scroll outputs.
- verify-art.cjs: DB16, binary alpha, exact 2×2 logical pixel blocks.
- preview-glyphs.mjs: generate 63 future scroll glyph previews using the existing pure compositor.
