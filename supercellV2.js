
// SUPERCELL V2
// Controlled storm life cycle

elements.storm_funnel = {
    color: ["#454951", "#555b63", "#747980"],
    behavior: behaviors.WALL,
    category: "gases",
    state: "gas",
    hidden: true,
    density: 0.5,

    tick: function(p) {
        if (pixelTicks - p.start > 12) {
            deletePixel(p.x, p.y);
        }
    }
};

elements.supercell = {
    color: ["#303640", "#454b55", "#626975"],
    behavior: behaviors.WALL,
    category: "gases",
    state: "gas",
    density: 0.7,
    temp: 15,

    tick: function(p) {
        if (p.birth === undefined) {
            p.birth = pixelTicks;
            p.intensity = 1 + Math.floor(Math.random() * 5);
        }

        let age = (pixelTicks - p.birth) % 1800;
        let x = p.x;
        let y = p.y;

        function spawn(name, dx, dy) {
            let nx = x + dx;
            let ny = y + dy;

            if (elements[name] &&
                !outOfBounds(nx, ny) &&
                isEmpty(nx, ny)) {
                createPixel(name, nx, ny);
            }
        }

        // Anvil and storm base
        if (Math.random() < 0.15) {
            spawn("cloud",
                Math.floor(Math.random() * 35) - 10,
                -5 - Math.floor(Math.random() * 5)
            );
        }

        // Rain core
        if (Math.random() < 0.08) {
            spawn("water",
                8 + Math.floor(Math.random() * 12),
                5
            );
        }

        // Occasional hail
        if (Math.random() < 0.008) {
            spawn("ice", 9, 6);
        }

        // Reduced lightning
        if (Math.random() < 0.0003) {
            spawn("lightning", 15, 8);
        }

        // Tornado life cycle
        let length = 0;
        let width = p.intensity + 2;

        if (age < 300) {
            length = 3;
        } else if (age < 600) {
            length = 3 + Math.floor((age - 300) / 10);
        } else if (age < 1200) {
            length = 40;
        } else if (age < 1500) {
            length = Math.floor((1500 - age) / 8);
            width = 1;
        }

        // Rotating funnel appearance
        if (pixelTicks % 4 === 0) {
            for (let h = 1; h <= length; h++) {
                let bend = Math.round(
                    Math.sin(h * 0.12 + age * 0.03) * 2
                );

                let w = Math.max(1,
                    Math.round(width * (1 - h / (length + 1)))
                );

                for (let i = -w; i <= w; i++) {
                    if (Math.random() < 0.65) {
                        spawn("storm_funnel", bend + i, h);
                    }
                }
            }
        }

        // Simulated debris
        if (age >= 600 && age < 1200) {
            if (Math.random() < 0.06) {
                spawn("dust",
                    Math.floor(Math.random() * 9) - 4,
                    35
                );
            }
        }

        // Slow storm movement
        if (pixelTicks % 120 === 0) {
            tryMove(p, p.x + 1, p.y);
        }
    }
};
