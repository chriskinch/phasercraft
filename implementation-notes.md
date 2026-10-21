Shatter adjustment requested: “Make one small adjustment to shatter. No travel time as a projectile. Instant cast on enemy.”

Removed Shatter's projectile default. Inherited Spell.castSpell now applies damage and consumes slows synchronously, then pays the unchanged 45 mana and starts the unchanged 1 second cooldown. All balance values, range, eligibility, recipe, and art remain as previously approved.

Shatter.startAnimation moves the effect to the target before playing its first animation frame. Existing explosion sound is retained there because the projectile callback formerly played it. Existing ice animation and its target-following updates are reused. No timers/listeners/colliders were added.

Regression uses real inherited castSpell at the constructor-free entity seam: immediate controlled damage, slow consumption, resource spend, cooldown start, no Projectile construction, target coordinates before anims.play, retained sound. Existing real inherited lifecycle coverage remains. Former projectile-arrival test now checks control state at cast.

Official Phaser Sprite animation API was consulted during original Shatter implementation: https://docs.phaser.io/api-documentation/class/gameobjects-sprite . Adjustment reuses existing documented anims.play hook and direct x/y positioning, without new engine API calls.
