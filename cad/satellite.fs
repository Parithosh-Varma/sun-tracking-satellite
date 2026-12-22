// Sci-fi sun-tracking satellite: every printable part, in mm.
// Z = the way the eye looks, X = along the wings, -Y = down on the stand.
const AF = 55;          // body: centre to flat
const WALL = 3;
const BODY_H = 80;
const WING_Z = 40;      // wing axle height
const GAP = 0.3;        // clearance on parts that slide or turn
const PRINTED = [color(0.90, 0.91, 0.93), color(0.16, 0.18, 0.21), color(0.96, 0.40, 0.10)];
const HULL = 0;
const DARK = 1;
const ACCENT = 2;

function xyz(x, y, z) { return vector(x, y, z) * millimeter; }

function hexPts(a, turn)
{
    var pts = [];
    for (var k = 0; k < 6; k += 1)
    {
        const t = (30 + turn + 60 * k) * degree;
        pts = append(pts, [a / cos(30 * degree) * cos(t), a / cos(30 * degree) * sin(t)]);
    }
    return pts;
}

function next(c is map) returns Id
{
    c.n[] += 1;
    return c.id + ("op" ~ c.n[]);
}

function outline(c is map, pl is Plane, pts is array) returns Id
{
    const sid = next(c);
    const sk = newSketchOnPlane(c.ctx, sid, { "sketchPlane" : pl });
    var p = [];
    for (var q in append(pts, pts[0]))
        p = append(p, vector(q[0], q[1]) * millimeter);
    skPolyline(sk, "line", { "points" : p });
    skSolve(sk);
    return sid;
}

// Extrudes a closed outline along the plane's normal. Returns the operation's id.
function prismId(c is map, pl is Plane, pts is array, depth) returns Id
{
    const sid = outline(c, pl, pts);
    const eid = next(c);
    opExtrude(c.ctx, eid, {
                "entities" : qSketchRegion(sid),
                "direction" : pl.normal,
                "endBound" : BoundingType.BLIND,
                "endDepth" : depth * millimeter
            });
    opDeleteBodies(c.ctx, next(c), { "entities" : qCreatedBy(sid, EntityType.BODY) });
    return eid;
}

function prism(c is map, pl is Plane, pts is array, depth) returns Query
{
    return qCreatedBy(prismId(c, pl, pts, depth), EntityType.BODY);
}

function flatPlane(z) returns Plane { return plane(xyz(0, 0, z), vector(0, 0, 1), vector(1, 0, 0)); }
// 2D x = X, 2D y = Z, extrudes toward -Y
function sidePlane(y) returns Plane { return plane(xyz(0, y, 0), vector(0, -1, 0), vector(1, 0, 0)); }

function block(c is map, x0, y0, z0, x1, y1, z1) returns Query
{
    const id = next(c);
    fCuboid(c.ctx, id, { "corner1" : xyz(x0, y0, z0), "corner2" : xyz(x1, y1, z1) });
    return qCreatedBy(id, EntityType.BODY);
}

function rod(c is map, a is Vector, b is Vector, r) returns Query
{
    const id = next(c);
    fCylinder(c.ctx, id, { "bottomCenter" : a, "topCenter" : b, "radius" : r * millimeter });
    return qCreatedBy(id, EntityType.BODY);
}

function lathe(c is map, pts is array) returns Query
{
    const sid = outline(c, sidePlane(0), pts);
    const id = next(c);
    opRevolve(c.ctx, id, {
                "entities" : qSketchRegion(sid),
                "axis" : line(xyz(0, 0, 0), vector(0, 0, 1)),
                "angleForward" : 360 * degree
            });
    opDeleteBodies(c.ctx, next(c), { "entities" : qCreatedBy(sid, EntityType.BODY) });
    return qCreatedBy(id, EntityType.BODY);
}

function join(c is map, parts is array) returns Query
{
    opBoolean(c.ctx, next(c), { "tools" : qUnion(parts), "operationType" : BooleanOperationType.UNION });
    return qUnion(parts);
}

function cut(c is map, target is Query, tools is array)
{
    opBoolean(c.ctx, next(c), { "targets" : target, "tools" : qUnion(tools), "operationType" : BooleanOperationType.SUBTRACTION });
}

function spin(angle) returns Transform
{
    return rotationAround(line(xyz(0, 0, 0), vector(0, 0, 1)), angle * degree);
}

function copyOf(c is map, q is Query, t is Transform) returns Query
{
    const id = next(c);
    opPattern(c.ctx, id, { "entities" : q, "transforms" : [t], "instanceNames" : ["copy"] });
    return qCreatedBy(id, EntityType.BODY);
}

function around(c is map, q is Query, angles is array) returns array
{
    // moves q to angles[0] and copies it to the rest
    var out = [];
    for (var a in angles)
        out = append(out, copyOf(c, q, spin(a)));
    opDeleteBodies(c.ctx, next(c), { "entities" : q });
    return out;
}

function chamferEnd(c is map, pid is Id, w)
{
    opChamfer(c.ctx, next(c), {
                "entities" : qAdjacent(qCapEntity(pid, CapType.END, EntityType.FACE), AdjacencyType.EDGE, EntityType.EDGE),
                "chamferType" : ChamferType.EQUAL_OFFSETS,
                "width" : w * millimeter
            });
}

function finish(c is map, q is Query, name is string, col)
{
    setProperty(c.ctx, { "entities" : q, "propertyType" : PropertyType.NAME, "value" : name });
    setProperty(c.ctx, { "entities" : q, "propertyType" : PropertyType.APPEARANCE, "value" : col });
    c.parts[] = append(c.parts[], { "name" : name, "q" : q });
}

const CORNERS = [30, 90, 150, 210, 270, 330];
const FIN_SIDES = [60, 120, 240, 300];

function cornerRods(c is map, z0, z1, r) returns array
{
    return around(c, rod(c, xyz(60, 0, z0), xyz(60, 0, z1), r), CORNERS);
}

function makeBody(c is map)
{
    var hull = prism(c, flatPlane(0), hexPts(AF, 0), BODY_H);
    cut(c, hull, [prism(c, flatPlane(-1), hexPts(AF - WALL, 0), BODY_H + 2)]);
    var add = [hull];
    // six armour posts, which take the lid screws
    var post = [];
    for (var p in hexPts(6, 30))
        post = append(post, [p[0] + 60, p[1]]);
    add = concatenateArrays([add, around(c, prism(c, flatPlane(0), post, BODY_H), CORNERS)]);
    // axle bearing and servo pillars on each wing side
    var inner = [rod(c, xyz(46.5, 0, WING_Z), xyz(AF - 1, 0, WING_Z), 15.5)];
    for (var y in [-6.4, 23.7])
        inner = append(inner, prism(c, sidePlane(y), [[AF - 1, 46], [38.4, 46], [38.4, 34], [AF - 1, 18.4]], 6.6));
    const right = join(c, inner);
    add = concatenateArrays([add, around(c, right, [0, 180])]);
    hull = join(c, add);

    var holes = [
        rod(c, xyz(30, 0, WING_Z), xyz(70, 0, WING_Z), 12 + GAP),
        rod(c, xyz(30, -8.4, WING_Z), xyz(47, -8.4, WING_Z), 0.9),
        rod(c, xyz(30, 19.4, WING_Z), xyz(47, 19.4, WING_Z), 0.9)];
    const drill = holes;
    holes = [];
    for (var d in drill)
        holes = concatenateArrays([holes, around(c, d, [0, 180])]);
    // fin slots and pointed windows, which print without support
    const wp = plane(xyz(46, 0, 0), vector(1, 0, 0), vector(0, 1, 0));
    const slot = block(c, 46, -1.5 - GAP / 2, 9.8, 60, 1.5 + GAP / 2, 36.2);
    const w1 = prism(c, wp, [[7, 20], [14.5, 12.5], [22, 20], [22, 58], [14.5, 65.5], [7, 58]], 14);
    const w2 = prism(c, wp, [[-7, 20], [-14.5, 12.5], [-22, 20], [-22, 58], [-14.5, 65.5], [-7, 58]], 14);
    for (var t in [slot, w1, w2])
        holes = concatenateArrays([holes, around(c, t, FIN_SIDES)]);
    holes = concatenateArrays([holes, cornerRods(c, -1, 14, 1.3), cornerRods(c, BODY_H - 14, BODY_H + 1, 1.3)]);
    cut(c, hull, holes);
    finish(c, hull, "Body", PRINTED[HULL]);
}

function makeBezel(c is map)
{
    const pid = prismId(c, flatPlane(BODY_H), hexPts(59, 0), 12);
    chamferEnd(c, pid, 7);
    const q = qCreatedBy(pid, EntityType.BODY);
    var holes = [rod(c, xyz(0, 0, 79), xyz(0, 0, 95), 35 + GAP), rod(c, xyz(0, 0, 79), xyz(0, 0, 83), 43 + GAP)];
    holes = concatenateArrays([holes, cornerRods(c, 79, 95, 1.7), cornerRods(c, 84, 95, 3.2)]);
    holes = concatenateArrays([holes, around(c, block(c, 45.5, -9, 79, 49, 9, 95), [0, 60, 120, 180, 240, 300])]);
    holes = concatenateArrays([holes, around(c, rod(c, xyz(39.3, 0, 82), xyz(39.3, 0, 89), 1.3), [30, 150, 270])]);
    cut(c, q, holes);
    finish(c, q, "Front armour", PRINTED[DARK]);
}

function makeEye(c is map)
{
    const eye = lathe(c, [[4.4, 95], [4.4, 91.5], [8, 91.5], [8, 84], [27, 84], [31, 87], [31, 80], [43, 80], [43, 82.8],
                [35, 82.8], [35, 98], [33, 100], [30, 100], [22, 93], [19.5, 93], [19.5, 87], [10.5, 87], [10.5, 95]]);
    var a = [];
    for (var k = 0; k < 12; k += 1)
        a = append(a, 15 + 30 * k);
    var holes = around(c, block(c, 32.5, -1.6, 93.5, 37, 1.6, 101), a);
    holes = append(holes, rod(c, xyz(0, 15, 83), xyz(0, 15, 88), 1.5));
    holes = concatenateArrays([holes, around(c, rod(c, xyz(39.3, 0, 79), xyz(39.3, 0, 84), 1.7), [30, 150, 270])]);
    cut(c, eye, holes);
    finish(c, eye, "Eye", PRINTED[HULL]);
    finish(c, lathe(c, [[10.8, 90.2], [19.2, 90.2], [19.2, 93.2], [18, 94.4], [12, 94.4], [10.8, 93.2]]),
        "Eye glow ring", color(0.25, 0.90, 1.0));
}

function makeBack(c is map)
{
    const pid = prismId(c, plane(xyz(0, 0, 0), vector(0, 0, -1), vector(1, 0, 0)), hexPts(59, 0), 12);
    chamferEnd(c, pid, 7);
    var q = qCreatedBy(pid, EntityType.BODY);
    cut(c, q, [prism(c, flatPlane(-8.5), hexPts(48, 0), 10)]);
    q = join(c, [q, block(c, -11, -11, -10, 11, 11, 0)]);
    var holes = [
        block(c, -6 - GAP / 2, -6 - GAP / 2, -13, 6 + GAP / 2, 6 + GAP / 2, 1),
        rod(c, xyz(-12, 0, -4.5), xyz(12, 0, -4.5), 1.7),
        rod(c, xyz(0, 27, -13), xyz(0, 27, 1), 3.3),
        block(c, -6.5, -31, -13, 6.5, -23, 1)];
    // shallow hexagon tiles, as on a flat antenna
    for (var k = 0; k < 6; k += 1)
    {
        var tile = [];
        for (var p in hexPts(10.5, 0))
            tile = append(tile, [p[0] + 27 * cos(60 * k * degree), p[1] + 27 * sin(60 * k * degree)]);
        holes = append(holes, prism(c, flatPlane(-13), tile, 2));
    }
    holes = concatenateArrays([holes, cornerRods(c, -13, 1, 1.7), cornerRods(c, -13, -4, 3.2)]);
    cut(c, q, holes);
    finish(c, q, "Back armour", PRINTED[DARK]);
}

function makeHub(c is map) returns Query
{
    const q = join(c, [
                rod(c, xyz(47, 0, WING_Z), xyz(56, 0, WING_Z), 12),
                rod(c, xyz(55.4, 0, WING_Z), xyz(59.4, 0, WING_Z), 17),
                block(c, 59, -16, WING_Z - 8, 75, 16, WING_Z + 8)]);
    cut(c, q, [
                block(c, 61, -17, WING_Z - 2.5 - GAP / 2, 76, 17, WING_Z + 2.5 + GAP / 2),
                block(c, 46, -10.5, WING_Z - 3.5, 49.5, 10.5, WING_Z + 3.5),          // servo arm
                rod(c, xyz(46, 0, WING_Z), xyz(62, 0, WING_Z), 1.5),
                rod(c, xyz(46, 0, WING_Z + 7.5), xyz(62, 0, WING_Z + 7.5), 1.75),       // wires
                rod(c, xyz(69, 9, 30), xyz(69, 9, 50), 1.7),
                rod(c, xyz(69, -9, 30), xyz(69, -9, 50), 1.7)]);
    return q;
}

// Holds the wing clear of the body's shadow. One end fits the hub's slot, the other holds the wing as the hub does.
const ARM = 40;

function makeWingArm(c is map) returns Query
{
    const q = prism(c, sidePlane(16), [[61.5, WING_Z - 2.5], [75.3, WING_Z - 2.5], [79, WING_Z - 6], [57 + ARM, WING_Z - 6], [59 + ARM, WING_Z - 8],
                [75 + ARM, WING_Z - 8], [75 + ARM, WING_Z + 8], [59 + ARM, WING_Z + 8], [57 + ARM, WING_Z + 6], [79, WING_Z + 6],
                [75.3, WING_Z + 2.5], [61.5, WING_Z + 2.5]], 32);
    var holes = [
        block(c, 61 + ARM, -17, WING_Z - 2.5 - GAP / 2, 76 + ARM, 17, WING_Z + 2.5 + GAP / 2),
        // pointed window, which prints on edge without support
        prism(c, flatPlane(WING_Z - 9), [[80, -3], [88, -11], [96, -3], [96, 3], [88, 11], [80, 3]], 18)];
    for (var x in [69, 69 + ARM])
        for (var y in [-9, 9])
            holes = append(holes, rod(c, xyz(x, y, 30), xyz(x, y, 50), 1.7));
    cut(c, q, holes);
    return q;
}

// Knuckles along the fold line, just above the panel. Wings are drawn ARM closer in, then moved out.
const FOLD_X = 174.5;
const FOLD_Z = WING_Z + 3;

function knuckles(c is map, ys is array, toward) returns array
{
    var out = [];
    for (var y in ys)
    {
        out = append(out, rod(c, xyz(FOLD_X, y - 6.8, FOLD_Z), xyz(FOLD_X, y + 6.8, FOLD_Z), 3));
        out = append(out, block(c, FOLD_X, y - 6.8, FOLD_Z - 3, FOLD_X + toward * 5, y + 6.8, FOLD_Z));
    }
    return out;
}

function cells(c is map, x0) returns array
{
    const zt = WING_Z + 2.5;
    return [block(c, x0, -34.3, zt - 2.2, x0 + 37.6, 34.3, zt + 1), block(c, x0 + 40.6, -34.3, zt - 2.2, x0 + 78.2, 34.3, zt + 1)];
}

function makeInner(c is map) returns Query
{
    const z0 = WING_Z - 2.5;
    var q = prism(c, flatPlane(z0), [[61.5, -14], [76, -14], [87, -40], [171, -40], [171, 40], [87, 40], [76, 14], [61.5, 14]], 5);
    q = join(c, concatenateArrays([[q, block(c, 170, -36, z0, FOLD_X - 0.15, 36, z0 + 1.9),
                        block(c, 77, -1, WING_Z + 2, 84, 1, WING_Z + 12)],
                    knuckles(c, [-28.4, 0, 28.4], -1)]));
    var holes = concatenateArrays([cells(c, 90),
            [rod(c, xyz(FOLD_X, -50, FOLD_Z), xyz(FOLD_X, 50, FOLD_Z), 1),
                rod(c, xyz(69, 9, 30), xyz(69, 9, 50), 1.7), rod(c, xyz(69, -9, 30), xyz(69, -9, 50), 1.7),
                rod(c, xyz(81, 4.2, 30), xyz(81, 4.2, 50), 2.6), rod(c, xyz(81, -4.2, 30), xyz(81, -4.2, 50), 2.6),   // light sensors
                rod(c, xyz(94, 0, 30), xyz(94, 0, 50), 1.5), rod(c, xyz(164, 0, 30), xyz(164, 0, 50), 1.5)]]);
    // chevrons on the back
    for (var x in [98, 122, 146])
        holes = append(holes, prism(c, flatPlane(z0 - 1), [[x, -34], [x + 14, 0], [x, 34], [x + 3, 34], [x + 17, 0], [x + 3, -34]], 1.8));
    cut(c, q, holes);
    return q;
}

function makeOuter(c is map) returns Query
{
    const z0 = WING_Z - 2.5;
    var q = prism(c, flatPlane(z0), [[178, -40], [262, -40], [289, -28.3], [289, -19.7], [274, -18], [263, -12],
                [263, 12], [274, 18], [289, 19.7], [289, 28.3], [262, 40], [178, 40]], 5);
    q = join(c, concatenateArrays([[q, block(c, FOLD_X + 0.15, -36, z0, 179, 36, z0 + 1.9)], knuckles(c, [-14.2, 14.2], 1)]));
    var holes = concatenateArrays([cells(c, 181), [rod(c, xyz(FOLD_X, -50, FOLD_Z), xyz(FOLD_X, 50, FOLD_Z), 1),
                rod(c, xyz(185, 0, 30), xyz(185, 0, 50), 1.5), rod(c, xyz(255, 0, 30), xyz(255, 0, 50), 1.5)]]);
    for (var x in [186, 210, 234])
        holes = append(holes, prism(c, flatPlane(z0 - 1), [[x, -34], [x + 14, 0], [x, 34], [x + 3, 34], [x + 17, 0], [x + 3, -34]], 1.8));
    cut(c, q, holes);
    return q;
}

function boughtCells(c is map, x0) returns array
{
    const z = WING_Z + 0.4;
    return [block(c, x0 + 0.3, -34, z, x0 + 37.3, 34, z + 1.8), block(c, x0 + 40.9, -34, z, x0 + 77.9, 34, z + 1.8)];
}

function makeWings(c is map, fold, track, bought)
{
    const hub = makeHub(c);
    const inner = makeInner(c);
    const outer = makeOuter(c);
    var near = [];
    var far = [];
    if (bought)
    {
        near = boughtCells(c, 90);
        far = boughtCells(c, 181);
    }
    if (fold != 0)
        opTransform(c.ctx, next(c), { "bodies" : qUnion(append(far, outer)),
                    "transform" : rotationAround(line(xyz(FOLD_X, 0, FOLD_Z), vector(0, -1, 0)), fold * degree) });
    opTransform(c.ctx, next(c), { "bodies" : qUnion(concatenateArrays([[inner, outer], near, far])), "transform" : transform(xyz(ARM, 0, 0)) });
    var all = [[hub, "Wing hub", PRINTED[ACCENT]], [makeWingArm(c), "Wing arm", PRINTED[HULL]], [inner, "Inner wing", PRINTED[DARK]], [outer, "Outer wing", PRINTED[DARK]]];
    for (var s in concatenateArrays([near, far]))
        all = append(all, [s, "Solar cell (buy)", color(0.05, 0.12, 0.42)]);
    var every = [];
    for (var a in all)
        every = append(every, a[0]);
    if (track != 0)
        opTransform(c.ctx, next(c), { "bodies" : qUnion(every),
                    "transform" : rotationAround(line(xyz(0, 0, WING_Z), vector(1, 0, 0)), track * degree) });
    // The left wing is the same parts turned half round, and tracks the same way
    const half = rotationAround(line(xyz(0, 0, 0), vector(0, 0, 1)), 180 * degree);
    const back = rotationAround(line(xyz(0, 0, WING_Z), vector(1, 0, 0)), 2 * track * degree);
    for (var a in all)
    {
        const other = copyOf(c, a[0], back * half);
        finish(c, a[0], a[1] ~ " R", a[2]);
        finish(c, other, a[1] ~ " L", a[2]);
    }
}

function makeFins(c is map)
{
    const fin = prism(c, sidePlane(1.5), [[49, 10], [55.3, 10], [55.3, 4], [60, 4], [60, -4], [80, -30], [91, -40], [96, -36], [86, 2], [66, 44], [55.3, 50],
                [55.3, 36], [49, 36]], 3);
    cut(c, fin, [prism(c, sidePlane(2), [[62, 8], [81, -20], [83, -16], [75, 6], [63, 32]], 4)]);
    const names = ["Fin A", "Fin B (sensor)", "Fin C", "Fin D"];
    const fins = around(c, fin, FIN_SIDES);
    for (var i = 0; i < 4; i += 1)
        finish(c, fins[i], names[i], PRINTED[i == 1 ? ACCENT : HULL]);

    // hexagonal sensor pod, pushed onto the tip of fin B
    var o = [];
    var n = [];
    for (var p in hexPts(12, 0))
        o = append(o, [p[0] + 92, p[1]]);
    for (var p in hexPts(10, 0))
        n = append(n, [p[0] + 92, p[1]]);
    const pod = prism(c, flatPlane(-58), o, 30);
    var holes = [prism(c, flatPlane(-59), n, 18), block(c, 74, -1.5 - GAP / 2, -41, 110, 1.5 + GAP / 2, -27)];
    for (var z in [-54, -50, -46])
        holes = append(holes, block(c, 78, -4, z, 106, 4, z + 1.8));
    cut(c, pod, holes);
    opTransform(c.ctx, next(c), { "bodies" : pod, "transform" : spin(120) });
    finish(c, pod, "Sensor pod", PRINTED[HULL]);
}

function makeArm(c is map)
{
    const arm = prism(c, plane(xyz(6, 0, 0), vector(-1, 0, 0), vector(0, 0, 1)),
        [[-1, -6], [-1, 6], [-34, 6], [-58, -26], [-58, -112], [-52, -112], [-52, -121.5], [-32, -121.5], [-32, -112], [-26, -112],
            [-40, -90], [-40, -32], [-28, -14], [-12.2, -14], [-12.2, -6]], 12);
    cut(c, arm, [rod(c, xyz(-7, 0, -4.5), xyz(7, 0, -4.5), 1.3)]);
    finish(c, arm, "Stand arm", PRINTED[DARK]);
}

function makeBase(c is map)
{
    // underside at y = -122, bevelled top at y = -112
    const pid = prismId(c, plane(xyz(0, -122, 0), vector(0, 1, 0), vector(1, 0, 0)), hexPts(72, 30), 10);
    chamferEnd(c, pid, 6);
    const q = qCreatedBy(pid, EntityType.BODY);
    cut(c, q, [block(c, -6 - GAP / 2, -121.8, -52 - GAP / 2, 6 + GAP / 2, -111, -32 + GAP / 2)]);
    finish(c, q, "Stand base", PRINTED[HULL]);
}

annotation { "Feature Type Name" : "Sci-fi satellite" }
export const satellite = defineFeature(function(context is Context, id is Id, definition is map)
    precondition
    {
        annotation { "Name" : "Wing fold (0 open, 180 shut)" }
        isInteger(definition.fold, { (unitless) : [0, 0, 180] } as IntegerBoundSpec);
        annotation { "Name" : "Wing tracking angle" }
        isInteger(definition.track, { (unitless) : [-90, 0, 90] } as IntegerBoundSpec);
        annotation { "Name" : "Show solar cells", "Default" : true }
        definition.bought is boolean;
        annotation { "Name" : "Show stand", "Default" : true }
        definition.stand is boolean;
        annotation { "Name" : "Check for overlaps" }
        definition.check is boolean;
    }
    {
        const c = { "ctx" : context, "id" : id, "n" : new box(0), "parts" : new box([]) };
        makeBody(c);
        makeBezel(c);
        makeEye(c);
        makeBack(c);
        makeWings(c, definition.fold, definition.track, definition.bought);
        makeFins(c);
        if (definition.stand)
        {
            makeArm(c);
            makeBase(c);
        }
        if (definition.check)
        {
            const ps = c.parts[];
            var bad = "";
            for (var p in ps)
                if (size(evaluateQuery(context, p.q)) != 1)
                    bad = bad ~ p.name ~ " has " ~ size(evaluateQuery(context, p.q)) ~ " pieces; ";
            for (var i = 0; i < size(ps); i += 1)
                for (var j = i + 1; j < size(ps); j += 1)
                    for (var hit in evCollision(context, { "tools" : ps[i].q, "targets" : ps[j].q }))
                        if (hit['type'] != ClashType.ABUT_NO_CLASS && hit['type'] != ClashType.ABUT_TOOL_IN_TARGET && hit['type'] != ClashType.ABUT_TOOL_OUT_TARGET && hit['type'] != ClashType.NONE)
                        {
                            bad = bad ~ ps[i].name ~ " x " ~ ps[j].name ~ "; ";
                            break;
                        }
            println("CHECK " ~ size(ps) ~ " parts: " ~ (bad == "" ? "no overlaps" : bad));
            reportFeatureInfo(context, id, "CHECK " ~ size(ps) ~ " parts: " ~ (bad == "" ? "no overlaps" : bad));
        }
    });
