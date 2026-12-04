
elements.supercell = {
    color: ["#343942", "#505661", "#737985"],
    behavior: behaviors.WALL,
    category: "gases",
    state: "gas",
    density: 0.7,

    tick: function(pixel) {
        let x = pixel.x;
        let y = pixel.y;
        let angle = pixelTicks * 0.06;

        function spawn(name, dx, dy) {
            let nx = x + dx;
            let ny = y + dy;

            if (elements[name] &&
                !outOfBounds(nx, ny) &&
                isEmpty(nx, ny)) {
                createPixel(name, nx, ny);
            }
        }

        // Rotating storm clouds
        if (Math.random() < 0.15) {
            spawn("cloud",
                Math.round(Math.cos(angle) * 8),
                Math.round(Math.sin(angle) * 3)
            );
        }

        // Anvil cloud
        if (Math.random() < 0.08) {
            spawn("cloud",
                Math.floor(Math.random() * 20) - 5,
                -6
            );
        }

        // Heavy rainfall
        if (Math.random() < 0.10) {
            spawn("water", 5, 4);
        }

        // Hail
        if (Math.random() < 0.02) {
            spawn("ice", 4, 5);
        }

        // Lightning
        if (Math.random() < 0.005) {
            spawn("lightning", 3, 4);
        }

        // Tornado formation
        if (Math.random() < 0.0005) {
            spawn("tornado", 0, 6);
        }
    }
};
