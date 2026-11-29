"""Room: enclosed 90s living room, rug, walnut TV cabinet, walnut coffee table, front-facing sofa,
bookshelf, window with rich night city diorama, floor & table lamps, plants, posters, props.

Executed by build_living_room.py in a shared namespace (helpers, materials M,
layout constants and base objects are already defined)."""

import math

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

# ---------------------------------------------------------------- local helpers (room only)

class Batch:
    """Many boxes / solids merged into ONE mesh with one material (keeps the GLB light)."""
    def __init__(self):
        self.bm = bmesh.new()

    def box(self, size, center, rot=(0, 0, 0), bevel=0.0):
        before = set(self.bm.verts)
        bmesh.ops.create_cube(self.bm, size=1.0)
        new = [v for v in self.bm.verts if v not in before]
        for v in new:
            v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        if bevel > 0:
            es = list({e for v in new for e in v.link_edges})
            bmesh.ops.bevel(self.bm, geom=es, offset=bevel, offset_type="OFFSET", segments=1,
                            profile=0.5, affect="EDGES", clamp_overlap=True)
            new = [v for v in self.bm.verts if v not in before]
        m = Matrix.Translation(Vector(center)) @ Euler(rot).to_matrix().to_4x4()
        bmesh.ops.transform(self.bm, matrix=m, verts=new)

    def cyl(self, r, depth, center, rot=(0, 0, 0), seg=16, r2=None):
        r_ = bmesh.ops.create_cone(self.bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=depth)
        m = Matrix.Translation(Vector(center)) @ Euler(rot).to_matrix().to_4x4()
        bmesh.ops.transform(self.bm, matrix=m, verts=r_["verts"])

    def sphere(self, r, center, scale=(1, 1, 1), seg=12):
        r_ = bmesh.ops.create_uvsphere(self.bm, u_segments=seg, v_segments=max(6, seg // 2), radius=r)
        m = Matrix.Translation(Vector(center)) @ Matrix.Diagonal(Vector((*scale, 1)))
        bmesh.ops.transform(self.bm, matrix=m, verts=r_["verts"])

    def done(self, name, mat, **kw):
        return finish(name, self.bm, mat, **kw)


def soft_box(size, radius, level=1):
    """Box with rounded edges, softened by a subdivision pass (a cushion, an arm)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=radius, offset_type="OFFSET", segments=2,
                    profile=0.5, affect="EDGES", clamp_overlap=True)
    me = bpy.data.meshes.new("soft_tmp")
    bm.to_mesh(me)
    bm.free()
    tmp = bpy.data.objects.new("soft_tmp", me)
    scene.collection.objects.link(tmp)
    sub = tmp.modifiers.new("soft", "SUBSURF")
    sub.levels = sub.render_levels = level
    bpy.context.view_layer.update()
    me2 = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp, do_unlink=True)
    bpy.data.meshes.remove(me)
    out = bmesh.new()
    out.from_mesh(me2)
    bpy.data.meshes.remove(me2)
    return out


def crown(bm, size, amount):
    """Puffs the +Z face up in the middle, like a filled cushion."""
    for v in bm.verts:
        if v.co.z > 0:
            nx, ny = 2 * v.co.x / size[0], 2 * v.co.y / size[1]
            v.co.z += amount * max(0.0, 1 - nx * nx) * max(0.0, 1 - ny * ny)


# ---------------------------------------------------------------- room shell (enclosed 4 walls + ceiling)

RUG_TOP = 0.008
WALL_Y = 0.78                      # TV wall inner face
BACK_Y = -3.10                     # rear wall behind the sofa
SIDE_X = -1.92                     # window wall inner face
SIDE_T = 0.22
RIGHT_X = 2.35                     # right wall inner face
WALL_H = 2.65
ROOM_D = WALL_Y - BACK_Y
ROOM_CY = (WALL_Y + BACK_Y) / 2
ROOM_W = (RIGHT_X + 0.04) - (SIDE_X - SIDE_T)
ROOM_CX = (RIGHT_X + 0.04 + SIDE_X - SIDE_T) / 2

rbox("Room_Floor", (ROOM_W, ROOM_D + 0.08, 0.02), (ROOM_CX, ROOM_CY, -0.01), M["oak"], uv_scale=1.0)
rbox("Room_Ceiling", (ROOM_W, ROOM_D + 0.08, 0.04), (ROOM_CX, ROOM_CY, WALL_H + 0.02), M["ceiling"])
rbox("Room_Wall", (ROOM_W, 0.04, WALL_H), (ROOM_CX, WALL_Y + 0.02, WALL_H / 2), M["wall"])
rbox("Room_WallRear", (ROOM_W, 0.04, WALL_H), (ROOM_CX, BACK_Y - 0.02, WALL_H / 2), M["wall"])
rbox("Room_WallRight", (0.04, ROOM_D, WALL_H), (RIGHT_X + 0.02, ROOM_CY, WALL_H / 2), M["wall"])

# Baseboards (trimmed at inner corners so faces never coplanar-overlap)
bb_t, bb_h = 0.016, 0.08
rbox("Room_Baseboard", (RIGHT_X - SIDE_X - 2 * bb_t, bb_t, bb_h),
     ((RIGHT_X + SIDE_X) / 2, WALL_Y - bb_t / 2, bb_h / 2), M["skirting"], bevel=0.003)
rbox("Room_BaseboardRear", (RIGHT_X - SIDE_X - 2 * bb_t, bb_t, bb_h),
     ((RIGHT_X + SIDE_X) / 2, BACK_Y + bb_t / 2, bb_h / 2), M["skirting"], bevel=0.003)
rbox("Room_BaseboardSide", (bb_t, ROOM_D, bb_h),
     (SIDE_X + bb_t / 2, ROOM_CY, bb_h / 2), M["skirting"], bevel=0.003)
rbox("Room_BaseboardRight", (bb_t, ROOM_D, bb_h),
     (RIGHT_X - bb_t / 2, ROOM_CY, bb_h / 2), M["skirting"], bevel=0.003)

# Subtle crown molding along ceiling perimeter
cm = Batch()
cm_t, cm_h = 0.024, 0.042
cm.box((RIGHT_X - SIDE_X - 2 * cm_t, cm_t, cm_h), ((RIGHT_X + SIDE_X) / 2, WALL_Y - cm_t / 2, WALL_H - cm_h / 2), bevel=0.004)
cm.box((RIGHT_X - SIDE_X - 2 * cm_t, cm_t, cm_h), ((RIGHT_X + SIDE_X) / 2, BACK_Y + cm_t / 2, WALL_H - cm_h / 2), bevel=0.004)
cm.box((cm_t, ROOM_D, cm_h), (SIDE_X + cm_t / 2, ROOM_CY, WALL_H - cm_h / 2), bevel=0.004)
cm.box((cm_t, ROOM_D, cm_h), (RIGHT_X - cm_t / 2, ROOM_CY, WALL_H - cm_h / 2), bevel=0.004)
cm.done("Room_CrownMolding", M["skirting"])

# Woven PlayStation-bordered rug anchoring coffee table cleanly in front of the sofa
RUG_CX, RUG_CY, RUG_W, RUG_D = 0.0, -0.92, 2.16, 1.48
rbox("Rug", (RUG_W, RUG_D, RUG_TOP), (RUG_CX, RUG_CY, RUG_TOP / 2), M["rug"], bevel=0.002, seg=1, uv=(0, 1))

# ---------------------------------------------------------------- TV cabinet (mid-century walnut, zero coplanar overlap)

CAB_W, CAB_D, CAB_H, LEG = 1.38, 0.46, 0.44, 0.10
CAB_Y = WALL_Y - 0.04 - CAB_D / 2
cab_front = CAB_Y - CAB_D / 2
T = 0.024
inner_h = CAB_H - LEG - 2 * T

# Top & bottom span full width; side panels sit cleanly BETWEEN top and bottom (no black z-fighting corners!)
rbox("Cabinet_Top", (CAB_W, CAB_D, T), (0, CAB_Y, CAB_H - T / 2), M["walnut"], bevel=0.004)
rbox("Cabinet_Bottom", (CAB_W, CAB_D, T), (0, CAB_Y, LEG + T / 2), M["walnut"], bevel=0.003)
for s in (-1, 1):
    rbox(f"Cabinet_Side_{'L' if s < 0 else 'R'}", (T, CAB_D - 0.002, inner_h),
         (s * (CAB_W - T) / 2, CAB_Y, LEG + T + inner_h / 2), M["walnut"], bevel=0.002)
rbox("Cabinet_Back", (CAB_W - 2 * T - 0.002, 0.008, inner_h),
     (0, CAB_Y + CAB_D / 2 - 0.006, LEG + T + inner_h / 2), M["walnut"])
rbox("Cabinet_Divider", (T * 0.8, CAB_D - 0.024, inner_h),
     (0.16, CAB_Y + 0.006, LEG + T + inner_h / 2), M["walnut"])
shelf_w = (0.16 - T * 0.4) - (-CAB_W / 2 + T) - 0.002
shelf_cx = (-CAB_W / 2 + T + 0.16 - T * 0.4) / 2
rbox("Cabinet_Shelf", (shelf_w, CAB_D - 0.032, 0.016), (shelf_cx, CAB_Y + 0.008, 0.27), M["walnut"], bevel=0.002)
# Right door with brass pull
door_w = (CAB_W / 2 - T) - (0.16 + T * 0.4) - 0.008
rbox("Cabinet_Door", (door_w, 0.018, inner_h - 0.008),
     (0.16 + T * 0.4 + 0.004 + door_w / 2, cab_front + 0.010, LEG + T + inner_h / 2), M["walnut"], bevel=0.003)
rbox("Cabinet_DoorPull", (0.008, 0.014, 0.095),
     (0.16 + 0.042, cab_front - 0.005, LEG + T + inner_h / 2), M["brass"], bevel=0.003)
for sx in (-1, 1):
    for sy in (-1, 1):
        x, y = sx * (CAB_W / 2 - 0.075), CAB_Y + sy * (CAB_D / 2 - 0.065)
        cylinder(f"Cabinet_Leg_{sx}_{sy}", 0.012, 0.020, LEG, (x, y, LEG / 2), M["walnut"], seg=16,
                 rot=(sy * 0.12, -sx * 0.12, 0))
        cylinder(f"Cabinet_LegCap_{sx}_{sy}", 0.0126, 0.0132, 0.016,
                 (x + sx * 0.005, y + sy * 0.005, 0.008), M["brass"], seg=16)

# Retro VCR / Media deck on lower cabinet shelf (left-center)
rbox("VCR_Body", (0.34, 0.24, 0.068), (-0.18, cab_front + 0.145, LEG + T + 0.034), M["tv_shell"], bevel=0.004)
rbox("VCR_Slot", (0.16, 0.004, 0.016), (-0.23, cab_front + 0.024, LEG + T + 0.044), M["recess"], bevel=0.001)
rbox("VCR_Display", (0.08, 0.003, 0.018), (-0.08, cab_front + 0.024, LEG + T + 0.042), M["green_led"])

# ---------------------------------------------------------------- coffee table ("table de salon", mid-century walnut)

TABLE_CX, TABLE_CY = 0.0, -0.82
TABLE_W, TABLE_D, TABLE_H = 1.18, 0.58, 0.345
TABLE_T = 0.024
TABLE_SHELF_Z = 0.135

# Beveled tabletop
rbox("CoffeeTable_Top", (TABLE_W, TABLE_D, TABLE_T), (TABLE_CX, TABLE_CY, TABLE_H - TABLE_T / 2),
     M["walnut"], bevel=0.007, seg=3)
# Recessed apron frame under tabletop
ap_h = 0.030
ap_z = TABLE_H - TABLE_T - ap_h / 2
ap_w, ap_d = TABLE_W - 0.10, TABLE_D - 0.10
ap = Batch()
for sy in (-1, 1):
    ap.box((ap_w, 0.018, ap_h), (TABLE_CX, TABLE_CY + sy * (ap_d / 2 - 0.009), ap_z), bevel=0.002)
for sx in (-1, 1):
    ap.box((0.018, ap_d - 0.038, ap_h), (TABLE_CX + sx * (ap_w / 2 - 0.009), TABLE_CY, ap_z), bevel=0.002)
ap.done("CoffeeTable_Apron", M["walnut"])

# Four splayed tapered walnut legs with brass ferrule caps aligned to exact leg tips!
ct_leg_h = TABLE_H - TABLE_T - RUG_TOP
ct_legs = Batch()
ct_caps = Batch()
shelf_z_mid = TABLE_SHELF_Z - 0.008
leg_at_shelf = {}
for sx in (-1, 1):
    for sy in (-1, 1):
        lx_mid = TABLE_CX + sx * (TABLE_W / 2 - 0.075)
        ly_mid = TABLE_CY + sy * (TABLE_D / 2 - 0.068)
        # Rotate so the bottom of each leg splays outward from center
        leg_rot = (-sy * 0.07, sx * 0.09, 0)
        mid = Vector((lx_mid, ly_mid, RUG_TOP + ct_leg_h / 2))
        rot_m = Euler(leg_rot).to_matrix()
        ct_legs.cyl(0.013, ct_leg_h, mid, rot=leg_rot, seg=18, r2=0.021)
        cap_c = mid + rot_m @ Vector((0, 0, -ct_leg_h / 2 + 0.015))
        ct_caps.cyl(0.0136, 0.030, cap_c, rot=leg_rot, seg=18, r2=0.0148)
        # Exact leg axis intersection at shelf_z_mid so the lower shelf joins straight into all 4 legs
        axis = rot_m @ Vector((0, 0, 1))
        t_sh = (shelf_z_mid - mid.z) / axis.z
        leg_at_shelf[(sx, sy)] = mid + axis * t_sh
ct_legs.done("CoffeeTable_Legs", M["walnut"])
ct_caps.done("CoffeeTable_LegCaps", M["brass"])

# Lower slatted magazine shelf: mortised directly into all 4 splayed legs (zero floating / zero corner gaps!)
slat_batch = Batch()
lx_sh = abs(leg_at_shelf[(1, 1)].x - TABLE_CX)
ly_sh = abs(leg_at_shelf[(1, 1)].y - TABLE_CY)
rail_t = 0.020
rail_h = 0.018
# Front & back long stretcher rails spanning leg-to-leg
for sy in (-1, 1):
    slat_batch.box((2 * lx_sh, rail_t, rail_h), (TABLE_CX, TABLE_CY + sy * ly_sh, shelf_z_mid), bevel=0.002)
# Left & right end stretcher rails spanning cleanly between front & back legs
for sx in (-1, 1):
    slat_batch.box((rail_t, 2 * ly_sh - rail_t + 0.002, rail_h), (TABLE_CX + sx * lx_sh, TABLE_CY, shelf_z_mid), bevel=0.002)
# 7 walnut slats spanning solidly between the left & right end rails
num_slats = 7
slat_span_x = 2 * lx_sh - rail_t + 0.004
slat_span_y = 2 * ly_sh - 2 * rail_t - 0.018
for i in range(num_slats):
    t = (i + 0.5) / num_slats - 0.5
    slat_batch.box((slat_span_x, 0.032, 0.011), (TABLE_CX, TABLE_CY + t * slat_span_y, TABLE_SHELF_Z - 0.0055), bevel=0.0015)
slat_batch.done("CoffeeTable_Shelf", M["walnut"])

# ---------------------------------------------------------------- jewel cases (PS1 cases with cover art / spines)

def jewel_case(name, center, rot, lying=False, cover_mat=None, spine_mat=None):
    """PS1 case 142 x 125 x 10.5 mm with a black spine strip and optional textured cover."""
    w, h, t = 0.142, 0.125, 0.0105
    if lying:
        size = (h, w, t)
        ob = rbox(name, size, center, cover_mat or M["case_clear"], bevel=0.0012, seg=1, rot=rot, uv=(0, 1))
        loc = Vector(center) + Euler(rot).to_matrix() @ Vector((-h / 2 + 0.006, 0, 0.0002))
        rbox(name + "_Spine", (0.012, w + 0.0004, t + 0.0006), tuple(loc), spine_mat or M["case_spine"], rot=rot)
    else:
        size = (t, w, h)
        ob = rbox(name, size, center, M["case_clear"], bevel=0.0012, seg=1, rot=rot)
        loc = Vector(center) + Euler(rot).to_matrix() @ Vector((0, -w / 2 + 0.006, 0))
        rbox(name + "_Spine", (t + 0.0006, 0.0124, h + 0.0004), tuple(loc), spine_mat or M["case_spine"], rot=rot)
        lab = Vector(center) + Euler(rot).to_matrix() @ Vector((0, -w / 2 - 0.0003, 0.008))
        rbox(name + "_Label", (t * 0.72, 0.0006, 0.072), tuple(lab), M["case_label"], rot=rot)
    return ob


# Row of PS1 cases standing on the TV cabinet's open upper shelf (batched for clean atlas UV + zero leaning clip!)
x0 = -CAB_W / 2 + T + 0.025
shelf_top = 0.27 + 0.008
cab_cl, cab_sp, cab_lb = Batch(), Batch(), Batch()
case_w, case_h, case_t = 0.142, 0.125, 0.0105
case_y = cab_front + 0.014 + case_w / 2
for i in range(16):
    cx = x0 + i * 0.0120 + case_t / 2
    cab_cl.box((case_t, case_w, case_h), (cx, case_y, shelf_top + case_h / 2), bevel=0.001)
    cab_sp.box((case_t + 0.0005, 0.0122, case_h + 0.0004), (cx, case_y - case_w / 2 + 0.006, shelf_top + case_h / 2))
    cab_lb.box((case_t * 0.72, 0.0006, 0.075), (cx, case_y - case_w / 2 - 0.0003, shelf_top + case_h / 2 + 0.006))
# One neatly angled case leaning against the row with exact non-clipping trig
lean = -0.26
last_right_x = x0 + 15 * 0.0120 + case_t
# Bottom corner sits on shelf_top, upper-left corner touches last_right_x cleanly
cz_lean = shelf_top + (case_h / 2) * math.cos(abs(lean)) + (case_t / 2) * math.sin(abs(lean)) + 0.0005
cx_lean = last_right_x + (case_h / 2) * math.sin(abs(lean)) + (case_t / 2) * math.cos(abs(lean)) + 0.004
cab_cl.box((case_t, case_w, case_h), (cx_lean, case_y, cz_lean), rot=(0, lean, 0), bevel=0.001)
cab_sp.box((case_t + 0.0005, 0.0122, case_h + 0.0004), (cx_lean, case_y - case_w / 2 + 0.006, cz_lean), rot=(0, lean, 0))
cab_lb.box((case_t * 0.72, 0.0006, 0.075), (cx_lean, case_y - case_w / 2 - 0.0003, cz_lean + 0.005), rot=(0, lean, 0))
cab_cl.done("Cabinet_Cases", M["case_clear"])
cab_sp.done("Cabinet_CaseSpines", M["case_spine"])
cab_lb.done("Cabinet_CaseLabels", M["case_label"], uv=(0, 2))

# Lower cabinet compartment: stack of cases left of the VCR
for i, mat_key in enumerate(("case_cover_a", "case_cover_b", "case_cover_c")):
    jewel_case(f"Case_Stack_{i}", (-0.52, cab_front + 0.13, LEG + T + 0.0053 + i * 0.0112),
               (0, 0, rng.uniform(-0.07, 0.07)), lying=True, cover_mat=M[mat_key])

# ---------------------------------------------------------------- props on the coffee table (ZERO clipping!)

# Lower coffee table shelf: magazines on left, stacked game cases on right
rbox("Magazine_Shelf_0", (0.21, 0.27, 0.007), (TABLE_CX - 0.26, TABLE_CY + 0.01, TABLE_SHELF_Z + 0.0035),
     M["magazine_b"], bevel=0.001, seg=1, rot=(0, 0, math.radians(6)), uv=(0, 1))
rbox("Magazine_Shelf_1", (0.21, 0.27, 0.007), (TABLE_CX - 0.24, TABLE_CY - 0.01, TABLE_SHELF_Z + 0.011),
     M["magazine"], bevel=0.001, seg=1, rot=(0, 0, math.radians(-5)), uv=(0, 1))
for i, mat_key in enumerate(("case_cover_c", "case_cover_a", "case_cover_b")):
    jewel_case(f"Case_TableShelf_{i}", (TABLE_CX + 0.26, TABLE_CY, TABLE_SHELF_Z + 0.0055 + i * 0.0112),
               (0, 0, rng.uniform(-0.10, 0.10)), lying=True, cover_mat=M[mat_key])

# Tabletop props (Z = TABLE_H = 0.345)
# Note: PS1 Console sits around (-0.16, -0.68) footprint X[-0.31,-0.01], Y[-0.79,-0.57]
#       PS1 Controller sits around (0.06, -0.95) footprint X[-0.03,0.15], Y[-1.02,-0.88]
# Left side: Retro PS1 Magazine + Game Case A + Memory Card
rbox("Magazine_1", (0.19, 0.25, 0.006), (-0.45, -0.71, TABLE_H + 0.003), M["magazine"], bevel=0.001, seg=1,
     rot=(0, 0, math.radians(10)), uv=(0, 1))
jewel_case("Case_Table_A", (-0.37, -0.97, TABLE_H + 0.0054), (0, 0, math.radians(-14)),
           lying=True, cover_mat=M["case_cover_a"])
rbox("Memory_Card", (0.056, 0.042, 0.007), (-0.18, -0.95, TABLE_H + 0.0035), M["card"] if "card" in M else material("Memory_Card", (0.42, 0.43, 0.46), 0.35),
     bevel=0.002, seg=1, rot=(0, 0, math.radians(18)), uv=(0, 1))

# Center-right: Game Case B + black PS1 disc + 90s CRT TV Remote
jewel_case("Case_Table_B", (0.34, -0.66, TABLE_H + 0.0054), (0, 0, math.radians(22)),
           lying=True, cover_mat=M["case_cover_b"])
cylinder("Game_Disc", 0.058, 0.058, 0.0014, (0.24, -0.81, TABLE_H + 0.0008), M["disc"], seg=64)
cylinder("Game_DiscHole", 0.0075, 0.0075, 0.0016, (0.24, -0.81, TABLE_H + 0.0009), M["walnut"], seg=24)

# 90s TV remote control at (0.15, -0.65)
rem_cx, rem_cy, rem_rot = 0.14, -0.66, math.radians(-12)
rbox("TV_Remote_Body", (0.046, 0.155, 0.015), (rem_cx, rem_cy, TABLE_H + 0.0075), M["remote_body"],
     bevel=0.004, seg=2, rot=(0, 0, rem_rot))
rem_btns = Batch()
rem_m = Matrix.Translation((rem_cx, rem_cy, TABLE_H + 0.0155)) @ Euler((0, 0, rem_rot)).to_matrix().to_4x4()
for row in range(6):
    for col in range(3):
        p = rem_m @ Vector(((col - 1) * 0.011, -0.045 + row * 0.016, 0))
        rem_btns.box((0.007, 0.008, 0.003), p, rot=(0, 0, rem_rot), bevel=0.001)
rem_btns.done("TV_Remote_Buttons", M["remote_btn"])
# Red power button on remote
p_pwr = rem_m @ Vector((-0.011, 0.058, 0))
rbox("TV_Remote_Power", (0.008, 0.008, 0.0035), p_pwr, M["tv_led"], rot=(0, 0, rem_rot), bevel=0.001)

# Right side: Retro Soda Can + Ceramic Mug on Cork Coaster + Snack Bowl with Crisps
can_x, can_y = 0.50, -0.68
cylinder("Soda_Can", 0.032, 0.032, 0.118, (can_x, can_y, TABLE_H + 0.059), M["can"], seg=36, bevel=0.004)
cylinder("Soda_Top", 0.028, 0.028, 0.002, (can_x, can_y, TABLE_H + 0.119), M["can_top"], seg=36)
rbox("Soda_Tab", (0.012, 0.018, 0.0015), (can_x, can_y - 0.004, TABLE_H + 0.121), M["can_top"], bevel=0.0005)

# Ceramic mug on a cork coaster at (0.31, -0.97)
mug_x, mug_y = 0.30, -0.97
cylinder("Mug_Coaster", 0.048, 0.048, 0.004, (mug_x, mug_y, TABLE_H + 0.002), M["cork"], seg=32, bevel=0.001)
bm = bmesh.new()
mug_prof = [(0.0, 0.0), (0.034, 0.0), (0.037, 0.006), (0.038, 0.084), (0.036, 0.088),
            (0.032, 0.088), (0.031, 0.010), (0.0, 0.008)]
pv = [bm.verts.new((r, 0, z)) for r, z in mug_prof]
pe = [bm.edges.new((pv[i], pv[i + 1])) for i in range(len(pv) - 1)]
bmesh.ops.spin(bm, geom=pv + pe, axis=(0, 0, 1), cent=(0, 0, 0), angle=2 * math.pi, steps=28)
bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
bmesh.ops.transform(bm, matrix=Matrix.Translation((mug_x, mug_y, TABLE_H + 0.004)), verts=bm.verts[:])
finish("Coffee_Mug", bm, M["ceramic_teal"], smooth_angle=60)
# Mug handle
tube("Coffee_MugHandle", [
    Vector((mug_x + 0.035, mug_y, TABLE_H + 0.072)),
    Vector((mug_x + 0.056, mug_y, TABLE_H + 0.066)),
    Vector((mug_x + 0.056, mug_y, TABLE_H + 0.030)),
    Vector((mug_x + 0.034, mug_y, TABLE_H + 0.024)),
], 0.0052, M["ceramic_teal"], res=10)
cylinder("Coffee_Liquid", 0.0315, 0.0315, 0.002, (mug_x, mug_y, TABLE_H + 0.074), M["coffee"], seg=28)

# Snack bowl with chips at (0.47, -0.94)
bowl_x, bowl_y = 0.47, -0.94
bm = bmesh.new()
prof = [(0.0, 0.0), (0.044, 0.0), (0.068, 0.026), (0.080, 0.048), (0.082, 0.052),
        (0.076, 0.052), (0.063, 0.030), (0.0, 0.006)]
pv = [bm.verts.new((r, 0, z)) for r, z in prof]
pe = [bm.edges.new((pv[i], pv[i + 1])) for i in range(len(pv) - 1)]
bmesh.ops.spin(bm, geom=pv + pe, axis=(0, 0, 1), cent=(0, 0, 0), angle=2 * math.pi, steps=28)
bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
bmesh.ops.transform(bm, matrix=Matrix.Translation((bowl_x, bowl_y, TABLE_H)), verts=bm.verts[:])
M["bowl"] = material("Snack_Bowl", (0.82, 0.79, 0.74), 0.28)
M["chips"] = material("Snack_Chips", (0.76, 0.54, 0.22), 0.72)
finish("Snack_Bowl", bm, M["bowl"], smooth_angle=60)
ch = Batch()
for i in range(18):
    a, r = rng.uniform(0, 6.28), rng.uniform(0, 0.048)
    ch.sphere(0.015, (bowl_x + math.cos(a) * r, bowl_y + math.sin(a) * r, TABLE_H + 0.026 + 0.015 * rng.random()),
              scale=(1.1, 0.9, 0.28), seg=8)
ch.done("Snack_Chips", M["chips"])

# ---------------------------------------------------------------- table lamp on the TV cabinet

lx, ly = -0.52, CAB_Y + 0.03
cylinder("Lamp_Base", 0.066, 0.072, 0.022, (lx, ly, CAB_H + 0.011), M["lamp_metal"], seg=40, bevel=0.004)
cylinder("Lamp_Stem", 0.0075, 0.0075, 0.27, (lx, ly, CAB_H + 0.155), M["brass"], seg=16)
cylinder("Lamp_Shade", 0.125, 0.082, 0.175, (lx, ly, CAB_H + 0.34), M["lamp_shade"], seg=48)

# ---------------------------------------------------------------- plants (zero clipping, stoneware pot + rim + saucer)

def leaf_into(bm, origin, direction, length, width, droop=0.5, fold=0.25):
    """Pointed leaf blade with a folded midrib, curved down; UV u = along, v = across."""
    uvl = bm.loops.layers.uv.verify()
    d = Vector(direction).normalized()
    q = d.to_track_quat("X", "Z")
    N, K = 8, 3
    rows = []
    for i in range(N + 1):
        u = i / N
        w = width * (math.sin(math.pi * min(1.0, u * 0.95 + 0.04)) ** 0.7) * (1.0 - 0.22 * u)
        row = []
        for j in range(-K, K + 1):
            v = j / K
            loc = Vector((u * length, v * w / 2, -abs(v) * w * fold * 0.5 - droop * (u * length) ** 2 * 1.15))
            row.append((bm.verts.new(origin + q @ loc), u, v))
        rows.append(row)
    for i in range(N):
        for j in range(2 * K):
            c = [rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]]
            f = bm.faces.new([x[0] for x in c])
            for lp, x in zip(f.loops, c):
                lp[uvl].uv = (x[1], x[2] * 0.5 + 0.5)


def terracotta_pot(prefix, px, py, z0, r_bot, r_top, h):
    """Pot with rolled lip collar and matching ceramic saucer."""
    cylinder(prefix + "_Saucer", r_bot + 0.018, r_bot + 0.028, 0.018, (px, py, z0 + 0.009), M["ceramic"], seg=36, bevel=0.003)
    cylinder(prefix + "_Pot", r_bot, r_top, h, (px, py, z0 + 0.014 + h / 2), M["ceramic"], seg=40, bevel=0.005)
    cylinder(prefix + "_PotRim", r_top + 0.009, r_top + 0.011, 0.026, (px, py, z0 + 0.014 + h - 0.012), M["ceramic"], seg=40, bevel=0.005)
    cylinder(prefix + "_Soil", r_top - 0.008, r_top - 0.008, 0.012, (px, py, z0 + 0.014 + h - 0.014), M["soil"], seg=36)
    return z0 + 0.014 + h - 0.010


# Floor rubber plant right of the TV cabinet (steered strictly clear of wall, poster & cabinet!)
px, py = CAB_W / 2 + 0.34, CAB_Y - 0.09
pot_z = terracotta_pot("Plant", px, py, 0.0, 0.098, 0.132, 0.25)
leaves = bmesh.new()
# Carefully chosen azimuths & heights so ZERO leaves touch WALL_Y (0.78), Cabinet (X=0.69), or Poster_B (Z>=0.98, Y>=0.75)
plant_specs = [
    (-2.35, 0.22, 0.44), (-1.75, 0.26, 0.56), (-1.10, 0.24, 0.62),
    (-0.45, 0.28, 0.52), (0.15,  0.22, 0.66), (0.75,  0.18, 0.58),
    (1.45,  0.12, 0.48), (2.40,  0.16, 0.42), (-0.85, 0.10, 0.72),
]
for i, (ang, lean, h) in enumerate(plant_specs):
    base = Vector((px, py, pot_z))
    d = Vector((math.cos(ang) * math.sin(lean), math.sin(ang) * math.sin(lean), math.cos(lean))).normalized()
    tip = base + d * h
    tube(f"Plant_Stem_{i}", [base, base + d * h * 0.52, tip], 0.0042, M["stem"], res=5)
    for k, t in enumerate((0.52, 0.76, 1.0)):
        pos = base + d * h * t
        a2 = ang + (k - 1) * 1.15
        # Bias outward directions slightly toward -Y (room interior) and +X (away from cabinet) if near wall/cab
        dx, dy = math.cos(a2), math.sin(a2)
        if pos.y + dy * 0.22 > WALL_Y - 0.10:
            dy = -abs(dy) * 0.6 - 0.3
        if pos.x + dx * 0.22 < CAB_W / 2 + 0.08 and pos.z < CAB_H + 0.15:
            dx = abs(dx) * 0.6 + 0.3
        out = Vector((dx, dy, 0.38 + 0.22 * k))
        leaf_into(leaves, pos, out, 0.17 + 0.04 * (k == 2), 0.095, droop=0.65, fold=0.32)
finish("Plant_Leaves", leaves, M["leaf"], uv=None, smooth_angle=60)

# ---------------------------------------------------------------- framed wall art (Posters B, C, D)

def wall_frame(name, w, h, center, normal_axis, mat):
    """Framed poster mounted flush on a wall: normal_axis in ('-Y', '+Y', '-X')."""
    fw = 0.022
    fd = 0.022
    cx, cy, cz = center
    fr = Batch()
    if normal_axis == "-Y":
        # Back wall facing -Y
        y = cy - fd / 2
        fr.box((w + 2 * fw, fd, fw), (cx, y, cz + h / 2 + fw / 2), bevel=0.002)
        fr.box((w + 2 * fw, fd, fw), (cx, y, cz - h / 2 - fw / 2), bevel=0.002)
        fr.box((fw, fd, h), (cx - w / 2 - fw / 2, y, cz), bevel=0.002)
        fr.box((fw, fd, h), (cx + w / 2 + fw / 2, y, cz), bevel=0.002)
        fr.done(name + "_Frame", M["frame"])
        rbox(name, (w, 0.004, h), (cx, cy - 0.006, cz), mat, uv=(0, 2))
    elif normal_axis == "+Y":
        # Rear wall behind sofa facing +Y
        y = cy + fd / 2
        fr.box((w + 2 * fw, fd, fw), (cx, y, cz + h / 2 + fw / 2), bevel=0.002)
        fr.box((w + 2 * fw, fd, fw), (cx, y, cz - h / 2 - fw / 2), bevel=0.002)
        fr.box((fw, fd, h), (cx - w / 2 - fw / 2, y, cz), bevel=0.002)
        fr.box((fw, fd, h), (cx + w / 2 + fw / 2, y, cz), bevel=0.002)
        fr.done(name + "_Frame", M["frame"])
        rbox(name, (w, 0.004, h), (cx, cy + 0.006, cz), mat, uv=(0, 2))
    elif normal_axis == "-X":
        # Right wall facing -X
        x = cx - fd / 2
        fr.box((fd, w + 2 * fw, fw), (x, cy, cz + h / 2 + fw / 2), bevel=0.002)
        fr.box((fd, w + 2 * fw, fw), (x, cy, cz - h / 2 - fw / 2), bevel=0.002)
        fr.box((fd, fw, h), (x, cy - w / 2 - fw / 2, cz), bevel=0.002)
        fr.box((fd, fw, h), (x, cy + w / 2 + fw / 2, cz), bevel=0.002)
        fr.done(name + "_Frame", M["frame"])
        rbox(name, (0.004, w, h), (cx - 0.006, cy, cz), mat, uv=(1, 2))


# Sunset rally poster above plant (lowered slightly so it frames nicely in hero view)
wall_frame("Poster_B", 0.42, 0.56, (1.06, WALL_Y, 1.27), "-Y", M["poster_b"])
# Retro vinyl / synthwave art print on the right wall
wall_frame("Poster_C", 0.52, 0.68, (RIGHT_X, -0.78, 1.38), "-X", M["poster_c"])
# Wide minimalist landscape / album triptych print behind the sofa
wall_frame("Poster_D", 0.92, 0.52, (0.0, BACK_Y, 1.44), "+Y", M["poster_d"])

# ================================================================ richer decor & materials

M["fringe"] = material("Rug_Fringe", (0.52, 0.46, 0.36), 0.95)
M["curtain"] = material("Curtain_Fabric", (0.20, 0.14, 0.15), 0.95)
M["radiator"] = material("Radiator_Paint", (0.74, 0.73, 0.69), 0.48)
M["vhs"] = material("VHS_Shell", (0.025, 0.025, 0.03), 0.4)
M["vhs_label"] = material("VHS_Label", (0.78, 0.76, 0.7), 0.68)
M["book_a"] = material("Book_Cloth_A", (0.18, 0.15, 0.13), 0.82)
M["book_b"] = material("Book_Cloth_B", (0.34, 0.22, 0.16), 0.82)
M["book_c"] = material("Book_Cloth_C", (0.14, 0.22, 0.28), 0.82)
M["boombox"] = material("Boombox_Plastic", (0.05, 0.05, 0.055), 0.4)
M["fig_white"] = material("Figurine_White", (0.82, 0.80, 0.74), 0.45)
M["fig_dark"] = material("Figurine_Dark", (0.06, 0.06, 0.07), 0.42)
M["card"] = material("Memory_Card", (0.44, 0.45, 0.48), 0.35)
M["switch"] = material("Wall_Switch", (0.85, 0.84, 0.80), 0.4)
M["clock_radio_led"] = material("ClockRadio_Display", (0.95, 0.14, 0.08), 0.3, emit=(1.0, 0.14, 0.08), emit_strength=1.8)

# ---- rug fringes at both short ends
fr = Batch()
for s in (-1, 1):
    for i in range(62):
        y = RUG_CY - RUG_D / 2 + 0.02 + i * (RUG_D - 0.04) / 61
        fr.box((0.042, 0.004, 0.003), (RUG_CX + s * (RUG_W / 2 + 0.020), y + rng.uniform(-0.002, 0.002), 0.0016),
               rot=(0, 0, s * rng.uniform(-0.10, 0.10)))
fr.done("Rug_Fringes", M["fringe"])

# ---- bookshelf / CD tower left of the cabinet (ZERO coplanar overlaps!)
bx, bw, bd, bh = -1.46, 0.66, 0.28, 1.64
by = WALL_Y - 0.04 - bd / 2
front = by - bd / 2
st = 0.022
# Side panels stop under the top board; inner boards sit cleanly between side panels!
rbox("Shelf_Board_Top", (bw, bd, st), (bx, by, bh - st / 2), M["walnut"], bevel=0.003)
rbox("Shelf_SideL", (st, bd - 0.002, bh - st), (bx - bw / 2 + st / 2, by, (bh - st) / 2), M["walnut"], bevel=0.002)
rbox("Shelf_SideR", (st, bd - 0.002, bh - st), (bx + bw / 2 - st / 2, by, (bh - st) / 2), M["walnut"], bevel=0.002)
rbox("Shelf_Back", (bw - 2 * st - 0.002, 0.008, bh - st), (bx, by + bd / 2 - 0.006, (bh - st) / 2), M["walnut"])
levels = [0.04, 0.36, 0.68, 1.00, 1.32]
for i, z in enumerate(levels):
    rbox(f"Shelf_Board_{i}", (bw - 2 * st - 0.002, bd - 0.014, st), (bx, by - 0.003, z), M["walnut"], bevel=0.002)
inner0, inner1 = bx - bw / 2 + st + 0.002, bx + bw / 2 - st - 0.002
ztop = lambda i: (levels[i] + st / 2) if i < len(levels) else bh

# row 0: VHS tapes (planar UV on labels so Three.js paints distinct colorful tape spines!)
v_s, v_l = Batch(), Batch()
x = inner0 + 0.016
while x < inner1 - 0.045:
    tw = 0.025 + 0.001 * rng.random()
    v_s.box((tw, 0.103, 0.187), (x + tw / 2, front + 0.14, ztop(0) + 0.0935), bevel=0.001)
    v_l.box((tw * 0.90, 0.0006, 0.155), (x + tw / 2, front + 0.14 - 0.0518, ztop(0) + 0.095))
    x += tw + 0.0014
v_s.done("Shelf_VHS", M["vhs"])
v_l.done("Shelf_VHS_Labels", M["vhs_label"], uv=(0, 2))

# row 1 & row 4: PS1 jewel cases with planar UV on spine labels for varied colorful spines!
def case_row(i, xa, xb, tag):
    cl, sp, lb = Batch(), Batch(), Batch()
    x = xa
    while x < xb - 0.014:
        cy, cz = front + 0.016 + 0.071, ztop(i) + 0.0625
        cl.box((0.0105, 0.142, 0.125), (x + 0.0053, cy, cz), bevel=0.001)
        sp.box((0.0110, 0.0124, 0.1254), (x + 0.0053, cy - 0.071 + 0.006, cz))
        lb.box((0.0076, 0.0006, 0.074), (x + 0.0053, cy - 0.0716, cz + 0.008))
        x += 0.0120
    cl.done(f"Shelf_Cases_{tag}", M["case_clear"])
    sp.done(f"Shelf_Spines_{tag}", M["case_spine"])
    lb.done(f"Shelf_Labels_{tag}", M["case_label"], uv=(0, 2))


case_row(1, inner0 + 0.010, inner1 - 0.010, "A")
case_row(4, inner0 + 0.010, inner0 + 0.36, "B")

# row 2: boombox with glowing green power LED + stacked audio cassettes
bb = Batch()
bbx, bbz = bx - 0.03, ztop(2)
bb.box((0.44, 0.16, 0.20), (bbx, front + 0.12, bbz + 0.10), bevel=0.012)
bb.box((0.28, 0.018, 0.018), (bbx, front + 0.12, bbz + 0.218), bevel=0.005)
for s in (-1, 1):
    bb.box((0.014, 0.018, 0.036), (bbx + s * 0.14, front + 0.12, bbz + 0.206), bevel=0.004)
bb.done("Boombox_Body", M["boombox"])
sg = Batch()
for s in (-1, 1):
    sg.cyl(0.056, 0.004, (bbx + s * 0.148, front + 0.12 - 0.081, bbz + 0.098), rot=(math.pi / 2, 0, 0), seg=24)
sg.done("Boombox_Speakers", M["tv_grille"])
tr = Batch()
tr.cyl(0.030, 0.006, (bbx, front + 0.12 - 0.081, bbz + 0.072), rot=(math.pi / 2, 0, 0), seg=18)
tr.box((0.105, 0.004, 0.048), (bbx, front + 0.12 - 0.081, bbz + 0.135))
tr.done("Boombox_Trim", M["tv_silver"])
rbox("Boombox_Tape", (0.085, 0.003, 0.038), (bbx, front + 0.12 - 0.0825, bbz + 0.158), M["case_clear"])
cylinder("Boombox_LED", 0.0035, 0.0035, 0.004, (bbx + 0.068, front + 0.12 - 0.082, bbz + 0.172), M["green_led"], seg=12, rot=(math.pi / 2, 0, 0))
# Small stack of 3 cassette tapes beside the boombox
cas = Batch()
for k in range(3):
    cas.box((0.068, 0.108, 0.015), (bx + 0.25, front + 0.12, bbz + 0.0075 + k * 0.016),
            rot=(0, 0, rng.uniform(-0.08, 0.08)), bevel=0.0015)
cas.done("Shelf_Cassettes", M["case_clear"])

# row 3: books + live digital clock radio (ClockRadio_Display UV-mapped for live HH:MM in room-life.ts!)
rbox("ClockRadio_Body", (0.17, 0.082, 0.076), (bx + 0.20, front + 0.11, ztop(3) + 0.038), M["boombox"], bevel=0.008)
rbox("ClockRadio_Display", (0.095, 0.003, 0.036), (bx + 0.185, front + 0.11 - 0.0415, ztop(3) + 0.041),
     M["clock_radio_led"], uv=(0, 2))
bk = {"book_a": Batch(), "book_b": Batch(), "book_c": Batch()}
x = inner0 + 0.014
names = list(bk)
k = 0
while x < bx + 0.07:
    t = rng.uniform(0.022, 0.038)
    h = rng.uniform(0.20, 0.265)
    bk[names[k % 3]].box((t, 0.19, h), (x + t / 2, front + 0.13, ztop(3) + h / 2), bevel=0.002)
    x += t + 0.0015
    k += 1
for n, b in bk.items():
    b.done("Shelf_Books_" + n[-1].upper(), M[n])

# row 4 remainder: figurine + lying stack
jewel_case("Case_ShelfStack_0", (bx + 0.21, front + 0.11, ztop(4) + 0.0054), (0, 0, 0.05), lying=True, cover_mat=M["case_cover_c"])
jewel_case("Case_ShelfStack_1", (bx + 0.21, front + 0.11, ztop(4) + 0.0164), (0, 0, -0.04), lying=True, cover_mat=M["case_cover_a"])
fg = Batch()
fg.cyl(0.028, 0.075, (bx + 0.115, front + 0.10, ztop(4) + 0.038), seg=16, r2=0.015)
fg.sphere(0.021, (bx + 0.115, front + 0.10, ztop(4) + 0.094))
fg.done("Shelf_FigureA", M["fig_white"])

# row 5 (top of bookshelf): small plant in rimmed terracotta pot
sp_z = terracotta_pot("ShelfPlant", bx + 0.04, by, bh, 0.044, 0.058, 0.092)
sl = bmesh.new()
for i in range(9):
    a = i * 2.39996
    leaf_into(sl, Vector((bx + 0.04, by, sp_z)), Vector((math.cos(a) * 0.35, math.sin(a) * 0.35, 1.0)),
              0.18 + 0.08 * (i % 3) / 2, 0.034, droop=0.35, fold=0.4)
finish("Shelf_PlantLeaves", sl, M["leaf"], uv=None, smooth_angle=60)

# ---- wall power outlet + subtle glowing power strip cleanly beside the TV cabinet
rbox("Wall_OutletPlate", (0.085, 0.008, 0.085), (0.81, WALL_Y - 0.004, 0.22), M["switch"], bevel=0.002)
cylinder("Wall_OutletSocket", 0.020, 0.020, 0.004, (0.81, WALL_Y - 0.009, 0.22), M["recess"], seg=20, rot=(math.pi / 2, 0, 0))
rbox("PowerStrip_Body", (0.20, 0.052, 0.026), (0.80, WALL_Y - 0.12, 0.013), M["switch"], bevel=0.003)
rbox("PowerStrip_Switch", (0.018, 0.012, 0.006), (0.875, WALL_Y - 0.12, 0.027), M["tv_led"], bevel=0.001)
tube("PowerStrip_Cord", [
    Vector((0.895, WALL_Y - 0.12, 0.014)),
    Vector((0.91, WALL_Y - 0.07, 0.06)),
    Vector((0.86, WALL_Y - 0.035, 0.15)),
    Vector((0.81, WALL_Y - 0.014, 0.22)),
], 0.0035, M["cable"], res=8)

# ---- window wall: clean opening (ZERO z-fighting corners!), raised blinds, sill props, rich night city
WIN_Y, WIN_Z, WIN_W, WIN_H = -0.82, 1.38, 1.08, 1.12
wy = WIN_Y
win_a, win_b = WIN_Y - WIN_W / 2, WIN_Y + WIN_W / 2
win_lo, win_hi = WIN_Z - WIN_H / 2, WIN_Z + WIN_H / 2

M["glass"] = material("Window_Glass", (0.70, 0.80, 0.92), 0.03)
M["glass"].node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.08
M["glass"].surface_render_method = "BLENDED"
M["blind_cord"] = material("Blind_Cord", (0.82, 0.80, 0.74), 0.9)

wall = Batch()
xc, y0_w, y1_w = SIDE_X - SIDE_T / 2, BACK_Y - 0.04, WALL_Y + 0.04
wall.box((SIDE_T, win_a - y0_w, WALL_H), (xc, (y0_w + win_a) / 2, WALL_H / 2))
wall.box((SIDE_T, y1_w - win_b, WALL_H), (xc, (win_b + y1_w) / 2, WALL_H / 2))
# Lower wall stops at win_lo - 0.028 so Window_Sill replaces that strip with ZERO coplanar z-fighting!
wall.box((SIDE_T, WIN_W, win_lo - 0.028), (xc, WIN_Y, (win_lo - 0.028) / 2))
wall.box((SIDE_T, WIN_W, WALL_H - win_hi), (xc, WIN_Y, (win_hi + WALL_H) / 2))
wall.done("Room_WallSide", M["wall"])

# Sash and crisp double-pane + upper transom frame
SASH_X = SIDE_X - 0.13
fr = Batch()
fr.box((0.055, WIN_W, 0.042), (SASH_X, WIN_Y, win_hi - 0.021), bevel=0.003)
fr.box((0.055, WIN_W, 0.042), (SASH_X, WIN_Y, win_lo + 0.021), bevel=0.003)
for yy in (win_a + 0.021, win_b - 0.021):
    fr.box((0.055, 0.042, WIN_H - 0.084), (SASH_X, yy, WIN_Z), bevel=0.003)
# Slim center vertical mullion + slim upper transom bar
fr.box((0.034, 0.024, WIN_H - 0.084), (SASH_X, WIN_Y, WIN_Z), bevel=0.002)
fr.box((0.030, WIN_W - 0.084, 0.020), (SASH_X, WIN_Y, win_hi - 0.28), bevel=0.002)
fr.done("Window_Frame", M["window_frame"])
rbox("Window_Glass", (0.004, WIN_W - 0.044, WIN_H - 0.044), (SASH_X, WIN_Y, WIN_Z), M["glass"])

# Window casing: top header & side jambs NEVER overlap (eliminates black z-fighting corners!)
casing = Batch()
cw_t = 0.016
cw_w = 0.068
casing.box((cw_t, WIN_W + 2 * cw_w, cw_w), (SIDE_X + cw_t / 2, WIN_Y, win_hi + cw_w / 2), bevel=0.003)
for yy in (win_a - cw_w / 2, win_b + cw_w / 2):
    casing.box((cw_t, cw_w, WIN_H), (SIDE_X + cw_t / 2, yy, WIN_Z), bevel=0.003)
# Bottom apron neatly below sill
casing.box((cw_t, WIN_W + 0.10, 0.048), (SIDE_X + cw_t / 2, WIN_Y, win_lo - 0.028 - 0.024), bevel=0.003)
casing.done("Window_Casing", M["window_frame"])

# Window sill extending into room ONLY to SIDE_X + 0.055 (4.5 cm clear of curtains!)
sill_x0 = SASH_X + 0.027
sill_x1 = SIDE_X + 0.055
rbox("Window_Sill", (sill_x1 - sill_x0, WIN_W + 0.14, 0.028),
     ((sill_x0 + sill_x1) / 2, WIN_Y, win_lo - 0.014), M["window_frame"], bevel=0.004)

# Sill props: tiny potted succulent + warm ceramic candle centered cleanly on the sill reveal
sill_px = SIDE_X - 0.052
cylinder("Sill_Pot", 0.030, 0.037, 0.060, (sill_px, win_b - 0.14, win_lo + 0.030), M["ceramic_cream"], seg=24, bevel=0.003)
cylinder("Sill_PotSoil", 0.033, 0.033, 0.005, (sill_px, win_b - 0.14, win_lo + 0.058), M["soil"], seg=20)
suc = Batch()
for k in range(10):
    a = k * 2.39996
    r = 0.009 + 0.011 * (k / 10)
    suc.sphere(0.012 - 0.003 * (k / 10),
               (sill_px + math.cos(a) * r, win_b - 0.14 + math.sin(a) * r, win_lo + 0.070 + 0.010 * (1 - k / 10)),
               scale=(0.85, 0.85, 1.35), seg=10)
suc.done("Sill_Succulent", M["succulent"])
cylinder("Sill_CandleJar", 0.025, 0.027, 0.050, (sill_px, win_a + 0.16, win_lo + 0.025), M["ceramic"], seg=24, bevel=0.003)
cylinder("Sill_CandleWax", 0.021, 0.021, 0.012, (sill_px, win_a + 0.16, win_lo + 0.046), M["candle_wax"], seg=20)

# Venetian blind, raised cleanly to the top ~15% so the night skyline is wide open!
BL_X = SIDE_X - 0.052
slat_l = WIN_W - 0.024
rbox("Blind_Headrail", (0.032, WIN_W - 0.014, 0.026), (BL_X, WIN_Y, win_hi - 0.013), M["blind"], bevel=0.003)
slats = Batch()
z = win_hi - 0.042
for i in range(4):
    slats.box((0.022, slat_l, 0.0015), (BL_X, WIN_Y, z), rot=(0, math.radians(32), 0))
    z -= 0.020
z += 0.008
for i in range(18):
    slats.box((0.022, slat_l, 0.0015), (BL_X + rng.uniform(-0.0008, 0.0008), WIN_Y, z),
              rot=(rng.uniform(-0.008, 0.008), rng.uniform(-0.03, 0.03), 0))
    z -= 0.0032
slats.done("Blind_Slats", M["blind"])
rail_z = z - 0.006
rbox("Blind_BottomRail", (0.025, slat_l, 0.010), (BL_X, WIN_Y, rail_z), M["blind"], bevel=0.002)
cords = Batch()
for yy in (WIN_Y - 0.34, WIN_Y + 0.34):
    for sx in (-1, 1):
        cords.box((0.0012, 0.0035, win_hi - 0.026 - rail_z), (BL_X + sx * 0.011, yy, (win_hi - 0.026 + rail_z) / 2))
cord_y = win_b - 0.055
cords.cyl(0.0012, win_hi - 0.026 - 1.18, (BL_X - 0.014, cord_y, (win_hi - 0.026 + 1.18) / 2), seg=6)
cords.cyl(0.007, 0.030, (BL_X - 0.014, cord_y, 1.18), seg=12, r2=0.0035)
cords.done("Blind_Cords", M["blind_cord"])
cylinder("Blind_Wand", 0.0035, 0.0035, 0.44, (BL_X - 0.014, win_a + 0.048, win_hi - 0.026 - 0.22), M["case_clear"], seg=8)

# ---- rich night city outside the window (aligned directly with window sightlines!)
def outside_mat(name, emit, strength=1.0, alpha=None):
    m = material(name, (0, 0, 0), 1.0, emit=emit, emit_strength=strength)
    if alpha is not None:
        m.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = alpha
        m.surface_render_method = "BLENDED"
    return m


GROUND_Z = -24.0
rbox("Outside_Sky", (0.05, 160, 100), (-54, 6, 16), outside_mat("Outside_Sky", (0.03, 0.05, 0.12)), uv=(1, 2))
# Moon positioned right in the upper-right sky sightline through the window!
MOON = (-51.5, 2.2, 8.8)
cylinder("Outside_Moon", 1.75, 1.75, 0.05, MOON, outside_mat("Outside_Moon", (0.95, 0.91, 0.82), 2.0), seg=48,
         rot=(0, math.pi / 2, 0), uv=(1, 2))
cylinder("Outside_MoonHalo", 8.5, 8.5, 0.02, (MOON[0] + 0.4, MOON[1], MOON[2]),
         outside_mat("Outside_MoonHalo", (0.35, 0.42, 0.62), alpha=0.35), seg=48, rot=(0, math.pi / 2, 0), uv=(1, 2))
rbox("Outside_Clouds", (0.02, 130, 42), (-46, 5, 12), outside_mat("Outside_Clouds", (0.12, 0.15, 0.24), alpha=0.3), uv=(1, 2))
# Warm urban street-canyon mist glow tucked low between near & mid buildings
rbox("Outside_StreetGlow", (0.02, 110, 16), (-19.5, 4, -7.2),
     outside_mat("Outside_StreetGlow", (0.55, 0.34, 0.22), alpha=0.22), uv=(1, 2))


def rich_skyline(name, x_front, depth_rng, top_rng, width_rng, gap_rng, emit,
                 y_from=-36.0, y_to=40.0, detail=True, extra=()):
    """Architectural skyline with stepped setbacks, penthouses, water towers, and roof antennas."""
    b = Batch()
    y = y_from
    idx = 0
    while y < y_to:
        w = rng.uniform(*width_rng)
        d = rng.uniform(*depth_rng)
        top = rng.uniform(*top_rng)
        xf = x_front + rng.uniform(-1.6, 1.6)
        cy = y + w / 2
        cx = xf - d / 2
        # Main shaft
        b.box((d, w, top - GROUND_Z), (cx, cy, (top + GROUND_Z) / 2))
        if detail:
            # Stepped upper crown / penthouse on taller buildings
            if idx % 3 == 0:
                pw, pd, ph = w * rng.uniform(0.52, 0.74), d * rng.uniform(0.55, 0.78), rng.uniform(1.0, 2.2)
                b.box((pd, pw, ph), (cx + rng.uniform(-0.3, 0.3), cy + rng.uniform(-w * 0.1, w * 0.1), top + ph / 2))
                # Spire or mast on crown
                if idx % 6 == 0:
                    b.cyl(0.08, 2.2, (cx, cy, top + ph + 1.1), seg=6)
            elif idx % 3 == 1:
                # Rooftop mechanical box + small chimney/vent
                bw_, bd_, bh_ = w * 0.28, d * 0.30, rng.uniform(0.6, 1.2)
                b.box((bd_, bw_, bh_), (cx + d * 0.12, cy - w * 0.18, top + bh_ / 2))
                # Classic rooftop water tower on stilts
                wt_y = cy + w * 0.22
                wt_x = cx + d * 0.18
                for sx_ in (-0.35, 0.35):
                    for sy_ in (-0.35, 0.35):
                        b.box((0.09, 0.09, 0.9), (wt_x + sx_, wt_y + sy_, top + 0.45))
                b.cyl(0.62, 1.15, (wt_x, wt_y, top + 1.45), seg=12)
                b.cyl(0.68, 0.45, (wt_x, wt_y, top + 2.22), seg=12, r2=0.04)
            else:
                # Roof parapet ledge + twin HVAC units
                b.box((d + 0.18, w + 0.18, 0.26), (cx, cy, top + 0.13))
                b.box((0.7, 0.9, 0.55), (cx + d * 0.15, cy + w * 0.12, top + 0.40))
        y += w + rng.uniform(*gap_rng)
        idx += 1
    for size, center in extra:
        b.box(size, center)
    return b.done(name, outside_mat(name.replace("Buildings", "Facade"), emit), uv_scale=1.0)


# Near apartment blocks across the avenue (varied heights with dramatic gaps exposing mid/far skyline!)
rich_skyline("Outside_Buildings_Near", -13.5, (5.5, 8.5), (-2.2, 1.4), (3.4, 6.2), (2.0, 4.6),
             (0.022, 0.025, 0.036), y_from=-32.0, y_to=34.0, detail=True)

# Mid skyline with featured stepped TV/radio towers & rooftop neon signs mounted ON buildings (never floating!)
TOWER_A = (-25.0, 0.6)
TOWER_A_TOP = 5.0
TOWER_B = (-27.0, 12.8)
TOWER_B_TOP = 6.2
SIGN_A = (-23.8, -4.0, 2.6)
SIGN_B = (-24.5, 6.4, 3.2)
SIGN_C = (-24.2, 17.5, 4.0)
rich_skyline("Outside_Buildings_Mid", -24.5, (5.5, 9.0), (-0.4, 3.8), (3.8, 7.6), (1.0, 3.2),
             (0.032, 0.038, 0.058), y_from=-40.0, y_to=44.0, detail=True,
             extra=[
                 # Featured stepped art-deco / telecom tower A
                 ((4.6, 4.0, TOWER_A_TOP - GROUND_Z), (TOWER_A[0], TOWER_A[1], (TOWER_A_TOP + GROUND_Z) / 2)),
                 ((3.0, 2.6, 1.6), (TOWER_A[0], TOWER_A[1], TOWER_A_TOP + 0.8)),
                 ((1.5, 1.4, 1.0), (TOWER_A[0], TOWER_A[1], TOWER_A_TOP + 2.0)),
                 ((0.18, 0.18, 2.2), (TOWER_A[0], TOWER_A[1], TOWER_A_TOP + 3.5)),
                 # Second skyline spire further right (seen from hero/sofa angle!)
                 ((5.0, 4.4, TOWER_B_TOP - GROUND_Z), (TOWER_B[0], TOWER_B[1], (TOWER_B_TOP + GROUND_Z) / 2)),
                 ((2.8, 2.6, 1.4), (TOWER_B[0], TOWER_B[1], TOWER_B_TOP + 0.7)),
                 ((0.16, 0.16, 2.0), (TOWER_B[0], TOWER_B[1], TOWER_B_TOP + 2.3)),
                 # Dedicated buildings supporting the 3 rooftop neon signs (+ steel mounting posts)
                 ((5.2, 4.6, SIGN_A[2] - GROUND_Z), (SIGN_A[0] - 2.2, SIGN_A[1], (SIGN_A[2] + GROUND_Z) / 2)),
                 ((0.14, 0.14, 0.75), (SIGN_A[0], SIGN_A[1] - 0.9, SIGN_A[2] + 0.35)),
                 ((0.14, 0.14, 0.75), (SIGN_A[0], SIGN_A[1] + 0.9, SIGN_A[2] + 0.35)),
                 ((5.2, 4.4, SIGN_B[2] - GROUND_Z), (SIGN_B[0] - 2.2, SIGN_B[1], (SIGN_B[2] + GROUND_Z) / 2)),
                 ((0.14, 0.14, 0.70), (SIGN_B[0], SIGN_B[1] - 0.8, SIGN_B[2] + 0.35)),
                 ((0.14, 0.14, 0.70), (SIGN_B[0], SIGN_B[1] + 0.8, SIGN_B[2] + 0.35)),
                 ((5.2, 4.2, SIGN_C[2] - GROUND_Z), (SIGN_C[0] - 2.2, SIGN_C[1], (SIGN_C[2] + GROUND_Z) / 2)),
                 ((0.14, 0.14, 0.70), (SIGN_C[0], SIGN_C[1] - 0.7, SIGN_C[2] + 0.35)),
                 ((0.14, 0.14, 0.70), (SIGN_C[0], SIGN_C[1] + 0.7, SIGN_C[2] + 0.35)),
             ])

# Blinking red aviation beacons on tower spires
cylinder("Outside_AviationLight", 0.24, 0.24, 0.24, (TOWER_A[0], TOWER_A[1], TOWER_A_TOP + 4.65),
         outside_mat("Outside_AviationLight", (1.0, 0.06, 0.03), 6.0), seg=12)
cylinder("Outside_AviationLight_B", 0.24, 0.24, 0.24, (TOWER_B[0], TOWER_B[1], TOWER_B_TOP + 3.35),
         outside_mat("Outside_AviationLight_B", (1.0, 0.06, 0.03), 6.0), seg=12)

# Tasteful distant rooftop neon accents bolted directly onto their building roofs
rbox("Outside_NeonWarm", (0.18, 2.4, 0.50), (SIGN_A[0], SIGN_A[1], SIGN_A[2] + 0.65), outside_mat("Outside_NeonWarm", (1.0, 0.52, 0.22), 2.4))
rbox("Outside_NeonCyan", (0.18, 2.1, 0.44), (SIGN_B[0], SIGN_B[1], SIGN_B[2] + 0.62), outside_mat("Outside_NeonCyan", (0.28, 0.76, 0.92), 2.0))
rbox("Outside_NeonCoral", (0.18, 1.9, 0.42), (SIGN_C[0], SIGN_C[1], SIGN_C[2] + 0.60), outside_mat("Outside_NeonCoral", (0.95, 0.30, 0.36), 2.1))

# Far atmospheric skyline silhouettes
rich_skyline("Outside_Buildings_Far", -38.0, (6.5, 11.0), (0.8, 6.4), (4.5, 10.5), (0.2, 2.2),
             (0.042, 0.052, 0.082), y_from=-50.0, y_to=54.0, detail=False)

# Distant passing aircraft strobe light (animated in room-life.ts!)
cylinder("Outside_Airplane", 0.16, 0.16, 0.16, (-45.0, -18.0, 11.5),
         outside_mat("Outside_Airplane", (1.0, 0.92, 0.82), 4.0), seg=10)

# ---- curtains + rod + brass rings on the window wall (ZERO clipping with sill or bookshelf!)
cx = SIDE_X + 0.125   # -1.795 -> curtain min X ≈ -1.821, sill max X = -1.865 (4.4 cm clear!)
rod = Batch()
rod_len = 2.36
rod.cyl(0.011, rod_len, (cx, wy, 2.12), rot=(math.pi / 2, 0, 0), seg=20)
for s in (-1, 1):
    rod.sphere(0.022, (cx, wy + s * (rod_len / 2), 2.12), seg=16)
    # Mounting brackets from wall face to rod
    rod.box((0.125, 0.016, 0.026), (SIDE_X + 0.0625, wy + s * 0.96, 2.12), bevel=0.002)
# Curtain rings along the two fabric spans
for y_start, y_end in ((wy + 0.60, wy + 1.08), (wy - 1.08, wy - 0.60)):
    for k in range(7):
        ry = y_start + (y_end - y_start) * (k / 6)
        rod.cyl(0.017, 0.005, (cx, ry, 2.12), rot=(math.pi / 2, 0, 0), seg=16)
rod.done("Curtain_Rod", M["brass"])

for tag, y0_c, y1_c in (("A", wy + 0.60, wy + 1.08), ("B", wy - 1.08, wy - 0.60)):
    bm = bmesh.new()
    NY, NZ = 40, 8
    grid = []
    for iy in range(NY + 1):
        t = iy / NY
        y = y0_c + (y1_c - y0_c) * t
        col = []
        for iz in range(NZ + 1):
            z = 2.09 - iz * (2.09 - 0.025) / NZ
            wave = 0.020 * math.sin(t * 2 * math.pi * 4.5 + (0.4 if tag == "A" else 1.2)) * (1.0 - 0.12 * iz / NZ)
            col.append(bm.verts.new((cx + wave, y, z)))
        grid.append(col)
    for iy in range(NY):
        for iz in range(NZ):
            bm.faces.new([grid[iy][iz], grid[iy + 1][iz], grid[iy + 1][iz + 1], grid[iy][iz + 1]])
    geom = bm.faces[:]
    dup = bmesh.ops.duplicate(bm, geom=geom)["geom"]
    dv = [e for e in dup if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=dv, vec=(-0.006, 0, 0))
    bmesh.ops.reverse_faces(bm, faces=[e for e in dup if isinstance(e, bmesh.types.BMFace)])
    finish("Curtain_" + tag, bm, M["curtain"], smooth_angle=80)

# Radiator centered under the window with brass thermostat valve
rad = Batch()
rad_x = SIDE_X + 0.048
for i in range(13):
    rad.box((0.052, 0.048, 0.50), (rad_x, wy - 0.44 + i * 0.0733, 0.40), bevel=0.012)
rad.box((0.050, 0.96, 0.038), (rad_x, wy, 0.655), bevel=0.009)
rad.box((0.050, 0.96, 0.038), (rad_x, wy, 0.155), bevel=0.009)
rad.done("Radiator", M["radiator"])
cylinder("Radiator_Valve", 0.014, 0.014, 0.042, (rad_x, wy + 0.505, 0.655), M["brass"], seg=14, rot=(math.pi / 2, 0, 0))

# ---- back-right wall: deep wall shelf with figurines, cases & trailing pothos + light switch
shx, shz = 1.74, 1.24
sh_d = 0.175
rbox("WallShelf_Board", (0.64, sh_d, 0.022), (shx, WALL_Y - sh_d / 2, shz), M["walnut"], bevel=0.003)
for s in (-1, 1):
    rbox(f"WallShelf_Bracket_{s}", (0.014, 0.12, 0.075), (shx + s * 0.25, WALL_Y - 0.062, shz - 0.048), M["lamp_metal"])
zt = shz + 0.011
# Cute small trailing plant on left end of wall shelf
cylinder("WallShelf_Pot", 0.034, 0.042, 0.065, (shx - 0.23, WALL_Y - 0.088, zt + 0.0325), M["ceramic_cream"], seg=24, bevel=0.003)
vl = bmesh.new()
for i in range(8):
    a = -2.4 + i * 0.42
    leaf_into(vl, Vector((shx - 0.23, WALL_Y - 0.088, zt + 0.064)),
              Vector((math.cos(a) * 0.7, math.sin(a) * 0.7 - 0.5, 0.35 - 0.25 * (i % 3))),
              0.09 + 0.03 * (i % 2), 0.042, droop=1.2, fold=0.3)
finish("WallShelf_VineLeaves", vl, M["leaf"], uv=None, smooth_angle=60)

# Robot figurine
fa, fb = Batch(), Batch()
rx_fig = shx - 0.08
fa.box((0.04, 0.03, 0.05), (rx_fig, WALL_Y - 0.088, zt + 0.045), bevel=0.004)
fa.box((0.03, 0.026, 0.03), (rx_fig, WALL_Y - 0.088, zt + 0.09), bevel=0.004)
fa.cyl(0.002, 0.03, (rx_fig, WALL_Y - 0.088, zt + 0.12), seg=6)
fa.box((0.01, 0.01, 0.03), (rx_fig - 0.028, WALL_Y - 0.088, zt + 0.04))
fa.box((0.01, 0.01, 0.03), (rx_fig + 0.028, WALL_Y - 0.088, zt + 0.04))
fa.box((0.012, 0.012, 0.03), (rx_fig - 0.008, WALL_Y - 0.088, zt + 0.015))
fa.box((0.012, 0.012, 0.03), (rx_fig + 0.008, WALL_Y - 0.088, zt + 0.015))
fa.done("Wall_FigureRobot", M["tv_silver"])
# Ceramic cat/bear figurine
bx_fig = shx + 0.05
fb.sphere(0.032, (bx_fig, WALL_Y - 0.088, zt + 0.032), (1, 1, 1.0))
fb.sphere(0.024, (bx_fig, WALL_Y - 0.088, zt + 0.084))
for s in (-1, 1):
    fb.sphere(0.010, (bx_fig + s * 0.018, WALL_Y - 0.088, zt + 0.105))
fb.done("Wall_FigureBlob", M["fig_white"])
# 4 PS1 jewel cases standing cleanly inside the 0.175 m deep shelf (zero wall clip!)
for i in range(4):
    jewel_case(f"Case_WallShelf_{i}", (shx + 0.18 + 0.0122 * i, WALL_Y - 0.092, zt + 0.0625), (0, 0, 0))

rbox("Switch_Plate", (0.08, 0.008, 0.12), (2.16, WALL_Y - 0.004, 1.08), M["switch"], bevel=0.003)
rbox("Switch_Rocker", (0.026, 0.006, 0.05), (2.16, WALL_Y - 0.010, 1.085), M["switch"], bevel=0.003, rot=(0.15, 0, 0))

# ---- sofa: 90s 3-seater DIRECTLY IN FRONT OF THE TV (facing +Y toward coffee table & CRT!)
M["sofa"] = material("Sofa_Fabric", (0.34, 0.26, 0.19), 0.95)
M["pillow"] = material("Sofa_Pillow", (0.36, 0.11, 0.10), 0.95)         # warm terracotta/rust
M["pillow_b"] = material("Sofa_Pillow_B", (0.58, 0.42, 0.14), 0.95)     # warm ochre/mustard
M["pillow_c"] = material("Sofa_Pillow_C", (0.14, 0.22, 0.30), 0.95)     # deep slate navy
M["throw"] = material("Sofa_Throw", (0.74, 0.68, 0.58), 0.96)           # cozy oatmeal knit blanket

SOFA_L, SOFA_D = 2.04, 0.90
SOFA_YAW = math.pi                 # local front (-Y) rotated 180° -> faces +Y directly toward TV!
SOFA_C = (0.0, -2.14, 0.0)
SOFA_M = Matrix.Translation(SOFA_C) @ Matrix.Rotation(SOFA_YAW, 4, "Z")


def sofa_part(name, bm, mat, center, rot=(0, 0, 0)):
    """Geometry in sofa space (front toward -Y); every part shares the sofa's node transform."""
    bmesh.ops.transform(bm, matrix=Matrix.Translation(center) @ Euler(rot).to_matrix().to_4x4(), verts=bm.verts[:])
    ob = finish(name, bm, mat, smooth_angle=70)
    ob.matrix_world = SOFA_M
    return ob


feet = Batch()
for sx in (-1, 1):
    for sy in (-1, 1):
        feet.cyl(0.020, 0.095, (sx * (SOFA_L / 2 - 0.12), sy * (SOFA_D / 2 - 0.10), 0.0475), seg=16, r2=0.028)
sofa_part("Sofa_Feet", feet.bm, M["walnut"], (0, 0, 0))
# Subtle walnut plinth rail under the upholstered base
plinth = Batch()
plinth.box((SOFA_L - 0.06, SOFA_D - 0.06, 0.036), (0, 0, 0.108), bevel=0.005)
sofa_part("Sofa_Plinth", plinth.bm, M["walnut"], (0, 0, 0))

sofa_part("Sofa_Base", soft_box((SOFA_L - 0.02, SOFA_D - 0.02, 0.19), 0.035), M["sofa"], (0, 0, 0.21))
for side, sx in (("L", -1), ("R", 1)):
    sofa_part(f"Sofa_Arm_{side}", soft_box((0.22, SOFA_D, 0.52), 0.08), M["sofa"], (sx * (SOFA_L / 2 - 0.11), 0, 0.38))
sofa_part("Sofa_Back", soft_box((SOFA_L - 0.04, 0.20, 0.50), 0.06), M["sofa"], (0, SOFA_D / 2 - 0.10, 0.55))

seat_w = (SOFA_L - 0.44) / 3
for i in range(3):
    size = (seat_w - 0.010, SOFA_D - 0.22, 0.15)
    bm = soft_box(size, 0.045, level=2)
    crown(bm, size, 0.020)
    sofa_part(f"Sofa_Seat_{i}", bm, M["sofa"], ((i - 1) * seat_w, -0.10, 0.375))
    size = (seat_w - 0.010, 0.43, 0.17)
    bm = soft_box(size, 0.06, level=2)
    crown(bm, size, 0.024)
    sofa_part(f"Sofa_BackCushion_{i}", bm, M["sofa"], ((i - 1) * seat_w, 0.18, 0.665), rot=(math.radians(78), 0, 0))

# Three distinct throw pillows nestled cleanly against back cushions (ZERO pillow-on-pillow clipping!)
pillow_specs = [
    ("Sofa_Pillow_0", M["pillow"],   (-0.58, 0.01, 0.62), (math.radians(66), -0.10,  0.26), (0.40, 0.38, 0.15)),
    ("Sofa_Pillow_1", M["pillow_b"], ( 0.60, 0.02, 0.62), (math.radians(66),  0.10, -0.30), (0.40, 0.38, 0.15)),
    ("Sofa_Pillow_2", M["pillow_c"], ( 0.02, 0.03, 0.59), (math.radians(70),  0.04,  0.06), (0.36, 0.34, 0.14)),
]
for pname, pmat, ploc, prot, psize in pillow_specs:
    bm = soft_box(psize, 0.07, level=2)
    for v in bm.verts:
        k = min(1.0, math.hypot(2 * v.co.x / psize[0], 2 * v.co.y / psize[1]) / math.sqrt(2))
        v.co.z *= 1 - 0.48 * k ** 2
    sofa_part(pname, bm, pmat, ploc, rot=prot)

# Cozy folded throw blanket draped over the right-hand armrest (which is on the room's LEFT when facing +Y!)
bm = bmesh.new()
# Profile curving cleanly over the arm top (local X = SOFA_L/2 - 0.11 = 0.91, top Z = 0.64)
arm_cx = SOFA_L / 2 - 0.11
pts_xz = [
    (arm_cx - 0.14, 0.46), (arm_cx - 0.125, 0.58), (arm_cx - 0.08, 0.648),
    (arm_cx, 0.655), (arm_cx + 0.08, 0.648), (arm_cx + 0.122, 0.58),
    (arm_cx + 0.126, 0.42), (arm_cx + 0.124, 0.24),
]
NY_T = 14
grid = []
for iy in range(NY_T + 1):
    ty = iy / NY_T
    y = -0.34 + ty * 0.46
    row = []
    for ix, (px_, pz_) in enumerate(pts_xz):
        ripple = 0.005 * math.sin(ty * math.pi * 3 + ix * 0.7)
        row.append(bm.verts.new((px_ + ripple, y, pz_ + 0.003 * math.sin(ty * math.pi * 2))))
    grid.append(row)
for iy in range(NY_T):
    for ix in range(len(pts_xz) - 1):
        bm.faces.new([grid[iy][ix], grid[iy + 1][ix], grid[iy + 1][ix + 1], grid[iy][ix + 1]])
bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.016)
sofa_part("Sofa_Throw", bm, M["throw"], (0, 0, 0))

# ---- round walnut side table beside the sofa (right side of sofa)
st_x, st_y, st_h = 1.42, -2.06, 0.50
cylinder("SideTable_Top", 0.23, 0.23, 0.022, (st_x, st_y, st_h - 0.011), M["walnut"], seg=36, bevel=0.005)
st_legs = Batch()
for k in range(3):
    a = k * (2 * math.pi / 3) + 0.35
    lx_ = st_x + math.cos(a) * 0.14
    ly_ = st_y + math.sin(a) * 0.14
    st_legs.cyl(0.011, st_h - 0.022, (lx_, ly_, (st_h - 0.022) / 2),
                rot=(-math.sin(a) * 0.10, math.cos(a) * 0.10, 0), seg=14, r2=0.016)
st_legs.done("SideTable_Legs", M["walnut"])
# Art book + small brass candle dish on side table
rbox("SideTable_Book", (0.20, 0.15, 0.022), (st_x - 0.02, st_y + 0.02, st_h + 0.011), M["book_b"], bevel=0.002,
     rot=(0, 0, math.radians(-18)))
cylinder("SideTable_Dish", 0.048, 0.056, 0.014, (st_x + 0.07, st_y - 0.07, st_h + 0.007), M["brass"], seg=24, bevel=0.002)

# ---- mid-century standing floor lamp in right corner (casts warm secondary fill across sofa & plant!)
fl_x, fl_y = 1.88, -1.68
cylinder("FloorLamp_Base", 0.15, 0.14, 0.026, (fl_x, fl_y, 0.013), M["lamp_metal"], seg=36, bevel=0.005)
cylinder("FloorLamp_Stem", 0.011, 0.011, 1.38, (fl_x, fl_y, 0.71), M["brass"], seg=18)
cylinder("FloorLamp_Shade", 0.21, 0.15, 0.28, (fl_x, fl_y, 1.48), M["floor_shade"], seg=48)

# ---- low walnut vinyl record crate under Poster_C on the right wall (adds warmth & life to right side!)
vc_x, vc_y = RIGHT_X - 0.24, -0.78
vc = Batch()
vc.box((0.36, 0.38, 0.016), (vc_x, vc_y, 0.018), bevel=0.002)
for sy in (-1, 1):
    vc.box((0.36, 0.016, 0.28), (vc_x, vc_y + sy * 0.182, 0.156), bevel=0.002)
for sx in (-1, 1):
    for sz in (0.09, 0.18, 0.265):
        vc.box((0.014, 0.348, 0.042), (vc_x + sx * 0.173, vc_y, sz), bevel=0.002)
vc.done("VinylCrate_Box", M["walnut"])
# Vinyl sleeves standing inside the crate
v_a, v_b, v_c = Batch(), Batch(), Batch()
v_batches = (v_a, v_b, v_c)
for k in range(14):
    vy = vc_y - 0.13 + k * 0.018
    tilt = 0.0 if k < 12 else -0.14
    v_batches[k % 3].box((0.31, 0.006, 0.31), (vc_x, vy, 0.182), rot=(tilt, 0, 0))
v_a.done("VinylCrate_SleevesA", M["book_a"])
v_b.done("VinylCrate_SleevesB", M["book_b"])
v_c.done("VinylCrate_SleevesC", M["book_c"])

# ---- wall clock between bookshelf and TV; Three.js turns the hands (room-life.ts)
M["clock_case"] = material("Clock_Case", (0.035, 0.035, 0.04), 0.35)
M["clock_dial"] = material("Clock_Dial", (0.9, 0.88, 0.82), 0.6)
M["clock_hand"] = material("Clock_Hand", (0.025, 0.025, 0.028), 0.45)
M["clock_second"] = material("Clock_HandSecond", (0.72, 0.07, 0.05), 0.45)
CLOCK_X, CLOCK_Z, CLOCK_R = -0.82, 1.06, 0.13
cylinder("Clock_Case", CLOCK_R - 0.004, CLOCK_R - 0.004, 0.03, (CLOCK_X, WALL_Y - 0.015, CLOCK_Z), M["clock_case"], seg=64,
         rot=(math.pi / 2, 0, 0))
bm = bmesh.new()
prof = [(CLOCK_R - 0.012, -0.03), (CLOCK_R - 0.01, -0.042), (CLOCK_R - 0.004, -0.047), (CLOCK_R + 0.001, -0.043),
        (CLOCK_R + 0.002, -0.03), (CLOCK_R, 0.0)]
pv = [bm.verts.new((r, y, 0)) for r, y in prof]
pe = [bm.edges.new((pv[i], pv[i + 1])) for i in range(len(pv) - 1)]
bmesh.ops.spin(bm, geom=pv + pe, axis=(0, 1, 0), cent=(0, 0, 0), angle=2 * math.pi, steps=64)
bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
bmesh.ops.transform(bm, matrix=Matrix.Translation((CLOCK_X, WALL_Y, CLOCK_Z)), verts=bm.verts[:])
finish("Clock_Rim", bm, M["clock_case"], smooth_angle=50)
cylinder("Clock_Dial", CLOCK_R - 0.011, CLOCK_R - 0.011, 0.002, (CLOCK_X, WALL_Y - 0.031, CLOCK_Z), M["clock_dial"], seg=64,
         rot=(math.pi / 2, 0, 0), uv=(0, 2))


def clock_hand(name, length, tail, w0, w1, depth, mat):
    """Flat tapered hand pointing at 12, its origin on the dial centre so one rotation about Y turns it."""
    bm = bmesh.new()
    pts = [(-w0 / 2, -tail), (w0 / 2, -tail), (w1 / 2, length), (0, length + w1), (-w1 / 2, length)]
    t = 0.0016
    front = [bm.verts.new((x, -t / 2, z)) for x, z in pts]
    back = [bm.verts.new((x, t / 2, z)) for x, z in pts]
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    for i in range(len(pts)):
        j = (i + 1) % len(pts)
        bm.faces.new([front[i], front[j], back[j], back[i]])
    ob = finish(name, bm, mat, smooth_angle=10)
    ob.location = (CLOCK_X, WALL_Y - depth, CLOCK_Z)
    return ob


clock_hand("Clock_HandHour", 0.062, 0.014, 0.011, 0.007, 0.034, M["clock_hand"])
clock_hand("Clock_HandMinute", 0.094, 0.016, 0.008, 0.005, 0.036, M["clock_hand"])
clock_hand("Clock_HandSecond", 0.100, 0.026, 0.0026, 0.0018, 0.038, M["clock_second"])
cylinder("Clock_Pin", 0.0045, 0.0045, 0.008, (CLOCK_X, WALL_Y - 0.038, CLOCK_Z), M["clock_second"], seg=16,
         rot=(math.pi / 2, 0, 0))

# ---- camera colliders: glTF extra "collider" = volume name. Three.js merges each volume's meshes
# into one box in the first member's frame, and keeps the orbiting camera out of it.
COLLIDERS = {
    "WallBack": ["Room_Wall"],
    "WallRear": ["Room_WallRear"],
    "WallSide": ["Room_WallSide", "Curtain_A", "Curtain_B", "Radiator"],
    "WallRight": ["Room_WallRight"],
    "Ceiling": ["Room_Ceiling"],
    "Bookshelf": ["Shelf_SideL", "Shelf_SideR", "Shelf_Back", "Shelf_Board_Top"],
    "PlantPot": ["Plant_Pot"],
    "Sofa": ["Sofa_Base", "Sofa_Arm_L", "Sofa_Arm_R", "Sofa_Back"],
    "FloorLamp": ["FloorLamp_Base", "FloorLamp_Shade"],
}
for volume, names in COLLIDERS.items():
    for n in names:
        OBJ[n]["collider"] = volume
