
// SUPERCELL V3 - EXTREME WEATHER ENGINE
// Sandboxels custom weather mod

(function() {

    const MAX_HEIGHT = 120;
    const MAX_WIDTH = 30;
    const LIFE = 2400;
    const WIND_DAMAGE = true;

    function valid(x, y) {
        return !outOfBounds(x, y);
    }

    function spawn(name, x, y) {
        if (elements[name] &&
            valid(x, y) && isEmpty(x, y)) {
            createPixel(name, x, y);
        }
    }

    // Temporary animated funnel particles
    elements.v3_funnel = {
        color: ["#45494c", "#606568", "#777b7d",
                "#383d40", "#919597"],
        behavior: behaviors.WALL,
        category: "gases",
        state: "gas",
        hidden: true,
        density: 0.5,
        tick: function(p) {
            if (p.born === undefined) {
                p.born = pixelTicks;
            }
            if (pixelTicks - p.born > 9) {
                deletePixel(p.x, p.y);
            }
        }
    };

    // Temporary storm clouds
    elements.v3_cloud = {
        color: ["#343a42", "#454c54",
                "#59616a", "#717981"],
        behavior: behaviors.WALL,
        category: "gases",
        state: "gas",
        hidden: true,
        density: 0.6,
        tick: function(p) {
            if (p.born === undefined) {
                p.born = pixelTicks;
            }
            if (pixelTicks - p.born > 35) {
                deletePixel(p.x, p.y);
            }
        }
    };

    // Main supercell engine
    elements.supercell_v3 = {
        color: ["#202832", "#343e49"],
        behavior: behaviors.WALL,
        category: "gases",
        state: "gas",
        density: 0.7,
        temp: 18,
        desc: "Animated supercell with a large tornado, precipitation and simulated winds.",

        tick: function(p) {

            if (p.birth === undefined) {
                p.birth = pixelTicks;
                p.power = 0.8 + Math.random() * 0.2;
                p.shape = Math.floor(Math.random() * 4);
            }

            let age = pixelTicks - p.birth;
            let x = p.x;
            let y = p.y;

            // Storm expiration
            if (age > LIFE) {
                deletePixel(x, y);
                return;
            }

            // Storm development
            let strength = Math.min(1, age / 250);

            if (age > 1900) {
                strength *= Math.max(
                    0, (LIFE - age) / 500
                );
            }

            // Find ground beneath the storm
            let ground = MAX_HEIGHT;

            for (let h = 1; h <= MAX_HEIGHT; h++) {
                if (!valid(x, y + h)) {
                    ground = h - 1;
                    break;
                }

                if (!isEmpty(x, y + h)) {
                    let q = pixelMap[x][y + h];

                    if (q && elements[q.element] &&
                        elements[q.element].state === "solid") {
                        ground = h - 1;
                        break;
                    }
                }
            }

            // Main cloud and rotating mesocyclone
            for (let n = 0; n < 35; n++) {

                let a = Math.random() * Math.PI * 2;
                let r = Math.sqrt(Math.random());

                let cx = Math.round(
                    Math.cos(a) * 38 * r
                );

                let cy = Math.round(
                    Math.sin(a) * 10 * r
                ) - 8;

                if (Math.random() < strength) {
                    spawn("v3_cloud", x + cx, y + cy);
                }
            }

            // Extended anvil cloud
            for (let n = 0; n < 18; n++) {
                spawn(
                    "v3_cloud",
                    x + Math.floor(Math.random() * 75) - 15,
                    y - 20 - Math.floor(Math.random() * 6)
                );
            }

            // Wall cloud
            for (let n = 0; n < 15; n++) {
                spawn(
                    "v3_cloud",
                    x + Math.floor(Math.random() * 31) - 15,
                    y + Math.floor(Math.random() * 5)
                );
            }

            // Rain core
            if (Math.random() < 0.35) {
                spawn(
                    "water",
                    x + 20 + Math.floor(Math.random() * 35),
                    y + 8
                );
            }

            // Hail core
            if (Math.random() < 0.025) {
                spawn(
                    "ice",
                    x + 25 + Math.floor(Math.random() * 20),
                    y + 9
                );
            }

            // Rare lightning
            if (Math.random() < 0.0005) {
                spawn("lightning", x + 40, y + 10);
            }

            // Tornado development
            let progress = Math.max(
                0, Math.min(1, (age - 150) / 300)
            );

            let rope = age > 1900
                ? Math.max(0, (LIFE - age) / 500)
                : 1;

            let length = Math.floor(
                ground * progress * rope
            );

            let baseWidth = MAX_WIDTH *
                p.power * strength * rope;

            // Rope, cone, stovepipe, wedge
            let shapes = [0.18, 0.50, 0.78, 1.0];
            let shape = shapes[p.shape];

            // Render animated tornado
            if (pixelTicks % 3 === 0 && length > 0) {

                for (let h = 1; h <= length; h++) {

                    let t = h / length;

                    let bend = Math.round(
                        Math.sin(
                            h * 0.08 + age * 0.035
                        ) * (2 + (1 - rope) * 6)
                    );

                    let w = Math.max(1, Math.round(
                        baseWidth *
                        (1 - t * (1 - shape))
                    ));

                    for (let i = -w; i <= w; i++) {

                        let rotation = Math.sin(
                            i * 0.35 +
                            h * 0.18 -
                            age * 0.25
                        );

                        if (Math.random() <
                            0.55 + rotation * 0.25) {

                            spawn(
                                "v3_funnel",
                                x + bend + i,
                                y + h
                            );
                        }
                    }
                }
            }

            // Touchdown and debris circulation
            if (progress >= 1 && rope > 0.5 &&
                ground < MAX_HEIGHT) {

                for (let n = 0; n < 5; n++) {

                    let dx = Math.floor(
                        Math.random() * 41
                    ) - 20;

                    let dy = Math.floor(
                        Math.random() * 5
                    );

                    if (Math.random() < 0.2) {
                        spawn(
                            "dust",
                            x + dx,
                            y + ground - dy
                        );
                    }
                }
            }

            // Simulated inflow and debris lifting
            if (WIND_DAMAGE && progress > 0.8) {

                const movable = [
                    "sand", "dust", "dirt",
                    "ash", "sawdust", "gravel",
                    "snow", "water", "mud",
                    "seed", "salt"
                ];

                for (let n = 0; n < 35; n++) {

                    let dx = Math.floor(
                        Math.random() * 101
                    ) - 50;

                    let dy = Math.floor(
                        Math.random() *
                        Math.max(1, ground)
                    ) + 1;

                    let nx = x + dx;
                    let ny = y + dy;

                    if (!valid(nx, ny) ||
                        isEmpty(nx, ny)) continue;

                    let q = pixelMap[nx][ny];

                    if (!q ||
                        !movable.includes(q.element)) {
                        continue;
                    }

                    let inward = dx > 0 ? -1 : 1;

                    let tx = nx + inward;
                    let ty = ny - 1;

                    if (valid(tx, ty) &&
                        isEmpty(tx, ty)) {
                        tryMove(q, tx, ty);
                    }
                }
            }

            // Slow eastward storm movement
            if (age % 90 === 0) {
                if (valid(x + 1, y) &&
                    isEmpty(x + 1, y)) {
                    tryMove(p, x + 1, y);
                }
            }
        }
    };

})();
