
// EL RENO 2013 - SANDBOXELS MOD
// Multiple-vortex wedge simulation

(function () {

    const MAX_WIDTH = 65;
    const MAX_HEIGHT = 150;
    const LIFETIME = 3600;
    const VORTICES = 4;
    const PARTICLE_BUDGET = 260;

    function spawn(name, x, y) {
        x = Math.round(x);
        y = Math.round(y);

        if (!outOfBounds(x, y) &&
            isEmpty(x, y) &&
            elements[name]) {
            createPixel(name, x, y);
        }
    }

    function particle(name, colors, lifetime) {
        elements[name] = {
            color: colors,
            behavior: behaviors.WALL,
            category: "gases",
            state: "gas",
            hidden: true,
            density: 0.5,
            temp: 20,

            tick: function(p) {
                if (p.created === undefined) {
                    p.created = pixelTicks;
                }

                if (pixelTicks - p.created > lifetime) {
                    deletePixel(p.x, p.y);
                }
            }
        };
    }

    particle("reno_cloud", [
        "#30363b", "#42494e", "#555c61",
        "#656c70"
    ], 45);

    particle("reno_funnel", [
        "#424748", "#565b5c", "#686d6e",
        "#797e7f"
    ], 14);

    particle("reno_vortex", [
        "#24292b", "#303638", "#383d40"
    ], 10);

    particle("reno_debris", [
        "#62594e", "#827666", "#49433b"
    ], 18);

    elements.el_reno = {
        color: ["#20252b", "#343b40"],
        behavior: behaviors.WALL,
        category: "gases",
        state: "gas",
        density: 0.7,
        temp: 18,

        desc: "El Reno inspired multiple-vortex tornado.",

        tick: function(p) {

            if (p.birth === undefined) {
                p.birth = pixelTicks;
            }

            let age = pixelTicks - p.birth;
            let x = p.x;
            let y = p.y;

            if (age > LIFETIME) {
                deletePixel(x, y);
                return;
            }

            // Reduce processing load
            if (age % 3 !== 0) return;

            // Storm growth and dissipation
            let growth = Math.min(1, age / 450);

            let expansion = Math.max(
                0, Math.min(1, (age - 450) / 300)
            );

            let decay = age > 2900
                ? Math.max(0, (LIFETIME-age)/700)
                : 1;

            let width = (12 + MAX_WIDTH * expansion)
                * growth * decay;

            // Detect surface below tornado
            let ground = MAX_HEIGHT;

            for (let h = 1; h <= MAX_HEIGHT; h++) {

                if (outOfBounds(x, y+h)) {
                    ground = h-1;
                    break;
                }

                if (!isEmpty(x, y+h)) {

                    let q = pixelMap[x][y+h];

                    if (q && elements[q.element] &&
                        elements[q.element].state === "solid") {

                        ground = h-1;
                        break;
                    }
                }
            }

            let length = Math.floor(
                ground * growth * decay
            );

            // Massive rotating storm cloud
            for (let n = 0; n < 65; n++) {

                let a = Math.random() * Math.PI * 2;
                let r = Math.sqrt(Math.random());

                spawn(
                    "reno_cloud",
                    x + Math.cos(a)*85*r,
                    y - 10 + Math.sin(a)*14*r
                );
            }

            // Anvil cloud
            for (let n = 0; n < 25; n++) {

                spawn(
                    "reno_cloud",
                    x - 25 + Math.random()*125,
                    y - 28 - Math.random()*6
                );
            }

            // Lowered wall cloud
            for (let n = 0; n < 25; n++) {

                spawn(
                    "reno_cloud",
                    x + (Math.random()-0.5)*75,
                    y + Math.random()*7
                );
            }

            // Multiple-vortex circulation
            if (length > 0) {

                for (let n = 0;
                     n < PARTICLE_BUDGET; n++) {

                    let h = Math.random()*length;
                    let t = h / length;

                    let bend = Math.sin(
                        t*3 + age*0.015
                    ) * 6;

                    let w = width*(0.75+t*0.25);

                    let offset =
                        (Math.random()*2-1)*w;

                    spawn(
                        "reno_funnel",
                        x+bend+offset,
                        y+h
                    );
                }

                // Four orbiting suction vortices
                for (let v = 0; v < VORTICES; v++) {

                    let angle = age*0.035 +
                        v*Math.PI*2/VORTICES;

                    let orbit = Math.cos(angle)
                        * width*0.7;

                    for (let n = 0; n < 25; n++) {

                        let h = length*
                            (0.35+Math.random()*0.65);

                        let swirl = Math.sin(
                            h*0.14+angle
                        )*4;

                        spawn(
                            "reno_vortex",
                            x+orbit+swirl+
                            (Math.random()-0.5)*7,
                            y+h
                        );
                    }
                }
            }

            // Rain-wrapped tornado
            for (let n = 0; n < 3; n++) {

                spawn(
                    "water",
                    x + (Math.random()-0.5)*170,
                    y + 8
                );
            }

            // Hail
            if (Math.random() < 0.08) {
                spawn("ice", x+50, y+10);
            }

            // Rare lightning
            if (Math.random() < 0.001) {
                spawn("lightning", x+65, y+12);
            }

            // Ground-level debris cloud
            if (growth >= 1 && decay > 0.4) {

                for (let n = 0; n < 25; n++) {

                    spawn(
                        "reno_debris",
                        x+(Math.random()*2-1)*width,
                        y+ground-Math.random()*8
                    );
                }
            }

            // Simulated destructive winds
            const loose = [
                "sand", "dirt", "dust", "gravel",
                "ash", "sawdust", "snow", "mud",
                "water", "seed", "salt", "wood"
            ];

            if (growth > 0.8) {

                for (let n = 0; n < 50; n++) {

                    let dx = Math.round(
                        (Math.random()*2-1)*width*1.3
                    );

                    let dy = Math.round(
                        Math.random()*Math.max(1,ground)
                    );

                    let nx = x+dx;
                    let ny = y+dy;

                    if (outOfBounds(nx,ny) ||
                        isEmpty(nx,ny)) continue;

                    let q = pixelMap[nx][ny];

                    if (!q ||
                        !loose.includes(q.element)) {
                        continue;
                    }

                    let tx = nx+(dx>0?-1:1);
                    let ty = ny-1;

                    if (!outOfBounds(tx,ty) &&
                        isEmpty(tx,ty)) {
                        tryMove(q,tx,ty);
                    }
                }
            }

            // Changing storm movement
            if (age % 60 === 0) {

                let direction =
                    age < 900 ? 1 :
                    age < 1500 ? -1 : 1;

                if (!outOfBounds(x+direction,y) &&
                    isEmpty(x+direction,y)) {

                    tryMove(p,x+direction,y);
                }
            }
        }
    };

})();
