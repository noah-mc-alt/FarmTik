"""Build the FarmTik prop library as one glTF/GLB file with Blender 5.x.

Headless usage:
  blender.exe -b --factory-startup --python tools/build_farm_models.py -- --out public/models/farm.glb

Every model is an empty with a stable name, parked at a distinct X offset in
Blender space. The integration layer clones the named empties and places them
in the Three.js yard. Wheels and the windmill rotor keep their own names so the
render layer can spin them. No textures are used: only Principled materials,
so the GLB stays small and loads without external files.
"""

import math
import os
import random
import sys

import bpy


def srgb_to_linear(value):
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


def rgb(hex_color):
    text = hex_color.lstrip('#')
    return tuple(srgb_to_linear(int(text[i:i + 2], 16) / 255.0) for i in (0, 2, 4))


PALETTE = {
    'red': ('#c0392b', 0.05, 0.72),
    'deep_red': ('#8e2b20', 0.02, 0.78),
    'roof': ('#a63a2b', 0.02, 0.78),
    'cream': ('#e9dfc6', 0.0, 0.86),
    'white': ('#f6f2e6', 0.0, 0.82),
    'wood': ('#9a6b42', 0.0, 0.84),
    'wood_dark': ('#5a3026', 0.0, 0.82),
    'glass': ('#8ecae6', 0.22, 0.16),
    'yellow': ('#e0b422', 0.08, 0.56),
    'hay': ('#d9b657', 0.0, 0.9),
    'silage': ('#b8a94a', 0.0, 0.94),
    'green': ('#3f8f4a', 0.04, 0.7),
    'lime': ('#9acd4a', 0.02, 0.76),
    'blue': ('#2b7fc4', 0.12, 0.5),
    'deep_blue': ('#1d4e78', 0.1, 0.56),
    'tire': ('#202827', 0.0, 0.92),
    'steel': ('#7d8794', 0.55, 0.42),
    'concrete': ('#b9b6a8', 0.0, 0.92),
    'cow_white': ('#f2efe6', 0.0, 0.9),
    'cow_black': ('#2b2b2b', 0.0, 0.86),
    'pink': ('#e8a7a0', 0.0, 0.8),
    'flower': ('#e4577a', 0.0, 0.72),
    'lamp': ('#ffe6a0', 0.0, 0.4),
    'barn_red': ('#8a3527', 0.0, 0.88),
    'aged_wood': ('#7b6a4d', 0.0, 0.9),
    'dark_wood': ('#51412e', 0.0, 0.9),
    'roof_rust': ('#8f4531', 0.1, 0.72),
    'concrete_grit': ('#a29e92', 0.0, 0.94),
    'galvanized': ('#a4aeaf', 0.45, 0.48),
    'meadow': ('#789746', 0.0, 0.96),
    'silage_yellow': ('#c9a83c', 0.0, 0.95),
    'machine_red': ('#b9382b', 0.18, 0.56),
    'machine_yellow': ('#d7ae2c', 0.16, 0.58),
    'machine_green': ('#3b7341', 0.12, 0.62),
    'paint_white': ('#deded6', 0.05, 0.54),
}

# Generated colour noise replaces flat toy paint. Each entry is a palette that
# is sampled with smooth value noise into a small image, embedded into the GLB.
TEXTURES = {
    'barn_red': ['#5e231c', '#8f3829', '#ad5136', '#4a1d17'],
    'aged_wood': ['#4d3f2c', '#7b6a4d', '#9b8560', '#3b3022'],
    'dark_wood': ['#2b2219', '#51412e', '#6b5439', '#1e1811'],
    'roof_rust': ['#5d2a20', '#8f4531', '#b4663e', '#4a211a'],
    'concrete_grit': ['#6f6d64', '#a29e92', '#c4bfae', '#5e5b54'],
    'galvanized': ['#6b7679', '#9aa5a8', '#cdd3cf', '#5d686b'],
    'meadow': ['#4f7130', '#789746', '#9dbb60', '#3d5c25'],
    'silage_yellow': ['#8c701f', '#c9a83c', '#e6c752', '#775d17'],
    'machine_red': ['#8b1f18', '#c0392b', '#dc5a3f', '#70170f'],
    'machine_yellow': ['#a67d14', '#d7ae2c', '#f0cc4c', '#8b6810'],
    'machine_green': ['#204a28', '#3b7341', '#5b9a5e', '#18391f'],
    'paint_white': ['#b8b7ae', '#deded6', '#f5f4ea', '#a5a49c'],
    'hay': ['#8c6f22', '#cfae45', '#e6c95f', '#735917'],
}

_MATERIALS = {}


def noise_image(name, colors):
    size = 128
    cells = 8
    rng = random.Random(sum(ord(char) for char in name) * 7919)
    grid = [[rng.random() for _ in range(cells + 1)] for _ in range(cells + 1)]
    pixels = []
    parsed = [rgb(color) for color in colors]
    for y in range(size):
        fy = y / size * cells
        iy = int(fy)
        ty = fy - iy
        for x in range(size):
            fx = x / size * cells
            ix = int(fx)
            tx = fx - ix
            top = grid[iy][ix] * (1 - tx) + grid[iy][ix + 1] * tx
            bottom = grid[iy + 1][ix] * (1 - tx) + grid[iy + 1][ix + 1] * tx
            value = top * (1 - ty) + bottom * ty
            scaled = min(len(parsed) - 1, value * len(parsed))
            low = int(scaled)
            high = min(low + 1, len(parsed) - 1)
            blend = scaled - low
            for channel in range(3):
                pixels.append(parsed[low][channel] * (1 - blend) + parsed[high][channel] * blend)
            pixels.append(1.0)
    image = bpy.data.images.new(name, width=size, height=size, alpha=True)
    image.pixels[:] = pixels
    return image


def material(name):
    if name in _MATERIALS:
        return _MATERIALS[name]
    hex_color, metallic, roughness = PALETTE[name]
    mat = bpy.data.materials.new('mat_' + name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    if name in TEXTURES:
        node = mat.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = noise_image(name, TEXTURES[name])
        mat.node_tree.links.new(node.outputs['Color'], bsdf.inputs['Base Color'])
    else:
        bsdf.inputs['Base Color'].default_value = rgb(hex_color) + (1.0,)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    _MATERIALS[name] = mat
    return mat


def new_root(name, index):
    empty = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(empty)
    empty.location = (index * 90.0, 0.0, 0.0)
    empty.empty_display_size = 0.5
    return empty


def part(root, name, kind, loc, size, mat_name, rot=(0.0, 0.0, 0.0), bevel=0.0, bake=False):
    if kind == 'box':
        bpy.ops.mesh.primitive_cube_add(size=1.0)
    elif kind == 'cyl':
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=1.0, depth=1.0)
    elif kind == 'cone':
        bpy.ops.mesh.primitive_cone_add(vertices=20, radius1=1.0, radius2=0.25, depth=1.0)
    elif kind == 'sphere':
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=1.0)
    else:
        raise ValueError('unknown primitive ' + kind)

    obj = bpy.context.object
    obj.name = name
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        modifier = obj.modifiers.new('soft_edges', 'BEVEL')
        modifier.width = bevel
        modifier.segments = 2
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    obj.rotation_euler = rot
    if bake:
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    obj.data.materials.append(material(mat_name))
    obj.parent = root
    obj.location = loc
    return obj


def box(root, name, loc, size, mat, rot=(0, 0, 0), bevel=0.05):
    return part(root, name, 'box', loc, size, mat, rot, bevel)


def cyl(root, name, loc, size, mat, rot=(0, 0, 0), bake=False):
    return part(root, name, 'cyl', loc, size, mat, rot, 0.0, bake)


def cone(root, name, loc, size, mat, rot=(0, 0, 0)):
    return part(root, name, 'cone', loc, size, mat, rot)


def sphere(root, name, loc, size, mat):
    return part(root, name, 'sphere', loc, size, mat)


def wheel(root, name, x, y, z, radius, width):
    sideways = (0.0, math.pi / 2.0, 0.0)
    cyl(root, name, (x, y, z), (width, radius * 2, radius * 2), 'tire', sideways, bake=True)
    cyl(root, name + '_Hub', (x + (width / 2 + 0.02) * (1 if x > 0 else -1), y, z),
        (0.06, radius * 0.95, radius * 0.95), 'steel', sideways, bake=True)


def gable_end(root, name, cx, cy, eave_z, width, rise, mat='aged_wood', thickness=0.24):
    """A filled triangular wall closing one end of a gable roof."""
    half = width / 2.0
    y0 = cy - thickness / 2.0
    y1 = cy + thickness / 2.0
    vertices = [
        (cx - half, y0, eave_z), (cx + half, y0, eave_z), (cx, y0, eave_z + rise),
        (cx - half, y1, eave_z), (cx + half, y1, eave_z), (cx, y1, eave_z + rise),
    ]
    # Both outward faces plus the three thin edges form a closed prism.
    faces = [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)]
    mesh = bpy.data.meshes.new(name + '_Mesh')
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = root
    obj.data.materials.append(material(mat))
    return obj


def gable_roof(root, name, cx, cy, z, width, length, mat='roof'):
    """Two opposite-sloped panels meeting at a ridge along Y, gables closed.

    Contract shared with src/world/structures.ts: ridge above eave, both gable
    ends filled, slopes of opposite sign, panels overhanging the eaves.
    """
    half = width / 2.0
    rise = width * 0.22
    slope = math.atan2(rise, half)
    overhang = 0.6
    panel = math.hypot(half, rise) + overhang
    cover = length + overhang * 2.0
    # Blender Y-rotation lowers +X for a positive angle, so the left panel
    # needs a NEGATIVE angle for its inner edge to climb to the ridge.
    left = box(root, name + '_Left', (cx - half / 2.0, cy, z + rise / 2.0),
               (panel, cover, 0.36), mat, rot=(0.0, -slope, 0.0), bevel=0.03)
    right = box(root, name + '_Right', (cx + half / 2.0, cy, z + rise / 2.0),
                (panel, cover, 0.36), mat, rot=(0.0, slope, 0.0), bevel=0.03)
    for end, offset in (('Front', -length / 2.0), ('Back', length / 2.0)):
        gable_end(root, name + '_Gable' + end, cx, cy + offset, z, width, rise)
    box(root, name + '_Ridge', (cx, cy, z + rise + 0.14),
        (0.62, cover + 0.3, 0.34), 'galvanized', bevel=0.04)
    for side in (-1, 1):
        box(root, name + '_Eave_%s' % side, (cx + side * half, cy, z - 0.04),
            (0.34, cover, 0.3), 'galvanized', bevel=0.03)
    return left, right


def glazed_cab(root, prefix, cx, cy, base_z, width, length, height, roof_mat='paint_white'):
    """Solid operator tub, four corner posts, glass on all four sides, roof.

    The stable node names (Cabin, CabinRoof, WindowFront, WindowSide_*) are
    kept so the render layer and QA tests can still identify a cab.
    """
    half_w = width / 2.0
    half_l = length / 2.0
    tub_h = 0.42
    box(root, prefix + '_Cabin', (cx, cy, base_z + tub_h / 2.0),
        (width, length, tub_h), roof_mat, bevel=0.08)
    pane_h = height - tub_h - 0.2
    center_z = base_z + tub_h + pane_h / 2.0 + 0.03
    for sx in (-1, 1):
        for sy in (-1, 1):
            box(root, '%s_Pillar_%s_%s' % (prefix, sx, sy),
                (cx + sx * (half_w - 0.1), cy + sy * (half_l - 0.1), center_z),
                (0.16, 0.16, pane_h + 0.16), roof_mat, bevel=0.03)
    box(root, prefix + '_WindowFront', (cx, cy - half_l + 0.05, center_z),
        (width - 0.32, 0.07, pane_h), 'glass', bevel=0.02)
    box(root, prefix + '_WindowRear', (cx, cy + half_l - 0.05, center_z),
        (width - 0.32, 0.07, pane_h), 'glass', bevel=0.02)
    for sx in (-1, 1):
        box(root, '%s_WindowSide_%s' % (prefix, sx),
            (cx + sx * (half_w - 0.05), cy, center_z),
            (0.07, length - 0.32, pane_h), 'glass', bevel=0.02)
    box(root, prefix + '_CabinRoof', (cx, cy, base_z + height + 0.08),
        (width + 0.16, length + 0.16, 0.18), roof_mat, bevel=0.06)
    return base_z + height + 0.18


def tractor(root):
    box(root, 'Tractor_Chassis', (0, 0, 0.92), (1.94, 3.5, 0.72), 'machine_yellow', bevel=0.12)
    box(root, 'Tractor_Engine', (0, -1.3, 1.18), (1.5, 1.25, 0.7), 'steel', bevel=0.08)
    box(root, 'Tractor_Hood', (0, -1.2, 1.65), (1.74, 1.7, 0.8), 'machine_yellow', bevel=0.16)
    box(root, 'Tractor_HoodSlope', (0, -2.12, 1.46), (1.6, 0.42, 0.5),
        'machine_yellow', rot=(0.28, 0, 0), bevel=0.08)
    box(root, 'Tractor_Grille', (0, -2.08, 1.6), (1.34, 0.12, 0.58), 'galvanized', bevel=0.03)
    for index in range(-2, 3):
        box(root, 'Tractor_GrilleBar_%d' % index, (index * 0.25, -2.16, 1.6),
            (0.07, 0.06, 0.5), 'steel', bevel=0.01)
    cyl(root, 'Tractor_Exhaust', (0.62, -1.5, 2.38), (0.16, 0.16, 1.6), 'steel')
    cyl(root, 'Tractor_ExhaustCap', (0.62, -1.5, 3.22), (0.27, 0.27, 0.16), 'dark_wood')
    cyl(root, 'Tractor_AirIntake', (-0.62, -1.5, 2.2), (0.2, 0.2, 0.7), 'steel')
    glazed_cab(root, 'Tractor', 0, 0.58, 1.8, 1.88, 1.9, 1.28, 'machine_yellow')
    box(root, 'Tractor_RoofBeacon', (0.52, 1.18, 3.25), (0.22, 0.22, 0.22), 'lamp', bevel=0.05)
    for side in (-1, 1):
        sphere(root, 'Tractor_Headlight_%s' % side, (side * 0.62, -2.1, 1.88),
               (0.3, 0.16, 0.24), 'lamp')
        box(root, 'Tractor_Indicator_%s' % side, (side * 0.82, -2.06, 2.1),
            (0.16, 0.12, 0.12), 'lamp', bevel=0.02)
        box(root, 'Tractor_MirrorArm_%s' % side, (side * 1.02, -0.2, 2.6),
            (0.44, 0.08, 0.08), 'steel', bevel=0.01)
        box(root, 'Tractor_Mirror_%s' % side, (side * 1.27, -0.2, 2.66),
            (0.16, 0.28, 0.24), 'glass', bevel=0.03)
        for step, step_z in enumerate((0.55, 0.95, 1.35)):
            box(root, 'Tractor_Step_%s_%d' % (side, step), (side * 1.1, -0.12, step_z),
                (0.5, 0.62, 0.1), 'galvanized', bevel=0.02)
        box(root, 'Tractor_Fender_%s' % side, (side * 1.1, 1.18, 1.62),
            (0.64, 2.05, 0.16), 'machine_yellow', bevel=0.07)
        box(root, 'Tractor_FenderLip_%s' % side, (side * 1.42, 1.18, 1.55),
            (0.1, 2.05, 0.14), 'steel', bevel=0.02)
        box(root, 'Tractor_RearLight_%s' % side, (side * 0.8, 1.82, 1.48),
            (0.2, 0.1, 0.16), 'lamp', bevel=0.02)
    box(root, 'Tractor_Hitch', (0, 1.95, 0.88), (0.54, 0.6, 0.2), 'steel', bevel=0.04)
    cyl(root, 'Tractor_FrontWeight', (0, -1.95, 0.72), (0.72, 0.72, 0.24), 'steel')
    wheel(root, 'Wheel_FL', -0.95, -1.38, 0.5, 0.48, 0.3)
    wheel(root, 'Wheel_FR', 0.95, -1.38, 0.5, 0.48, 0.3)
    wheel(root, 'Wheel_RL', -1.06, 1.18, 0.8, 0.8, 0.42)
    wheel(root, 'Wheel_RR', 1.06, 1.18, 0.8, 0.8, 0.42)


def harvester(root):
    box(root, 'Harvester_Chassis', (0, 0, 0.95), (2.2, 4.2, 0.7), 'steel', bevel=0.1)
    box(root, 'Harvester_Body', (0, -0.15, 1.72), (2.26, 3.9, 1.55), 'machine_red', bevel=0.16)
    box(root, 'Harvester_Engine', (0, 1.35, 2.6), (2.0, 1.4, 0.9), 'machine_red', bevel=0.12)
    box(root, 'Harvester_EngineGrille', (0, 2.07, 2.55), (1.5, 0.12, 0.62),
        'galvanized', bevel=0.03)
    box(root, 'Harvester_Tank', (0, 0.35, 3.05), (1.98, 2.2, 0.78), 'machine_yellow', bevel=0.12)
    box(root, 'Harvester_TankLid', (0, 0.35, 3.5), (1.82, 1.9, 0.12), 'steel', bevel=0.04)
    for side in (-1, 1):
        box(root, 'Harvester_SidePanel_%s' % side, (side * 1.18, -0.3, 1.92),
            (0.1, 2.7, 1.15), 'deep_red', bevel=0.03)
    glazed_cab(root, 'Harvester', -0.38, -1.32, 2.4, 1.5, 1.3, 1.25, 'machine_red')
    cyl(root, 'Harvester_UnloadTube', (0.5, 0.35, 3.72), (0.24, 0.24, 2.3),
        'galvanized', (0, 0, math.pi / 2.7), bake=True)
    box(root, 'Harvester_UnloadSpout', (1.18, 0.35, 4.3), (0.42, 0.42, 0.3),
        'steel', bevel=0.04)
    box(root, 'Harvester_FeederHouse', (0, -2.1, 1.4), (1.4, 1.05, 0.75),
        'machine_red', bevel=0.08)
    box(root, 'Harvester_Header', (0, -2.85, 0.88), (4.8, 0.88, 0.44),
        'machine_yellow', bevel=0.07)
    box(root, 'Harvester_HeaderLip', (0, -3.32, 0.65), (4.8, 0.18, 0.2),
        'steel', bevel=0.03)
    for index in range(-4, 5):
        box(root, 'Harvester_Tooth_%d' % index, (index * 0.53, -3.26, 0.86),
            (0.1, 0.7, 0.55), 'galvanized', bevel=0.02)
    cyl(root, 'Harvester_Reel', (0, -2.98, 1.58), (4.5, 0.22, 0.22),
        'galvanized', (0, math.pi / 2, 0), bake=True)
    for index in range(-3, 4):
        box(root, 'Harvester_ReelBat_%d' % index, (index * 0.62, -2.98, 1.88),
            (0.09, 0.14, 0.62), 'dark_wood', bevel=0.01)
    box(root, 'Harvester_Beacon', (-0.38, -1.2, 3.95), (0.2, 0.2, 0.2), 'lamp', bevel=0.04)
    for side in (-1, 1):
        box(root, 'Harvester_Mirror_%s' % side, (side * 1.2, -1.0, 3.05),
            (0.22, 0.3, 0.22), 'glass', bevel=0.03)
    wheel(root, 'Wheel_FL', -1.05, -1.1, 0.46, 0.46, 0.3)
    wheel(root, 'Wheel_FR', 1.05, -1.1, 0.46, 0.46, 0.3)
    wheel(root, 'Wheel_RL', -1.28, 1.05, 0.9, 0.9, 0.46)
    wheel(root, 'Wheel_RR', 1.28, 1.05, 0.9, 0.9, 0.46)


def seeder(root):
    box(root, 'Seeder_Frame', (0, 0, 0.78), (2.1, 2.8, 0.38), 'galvanized', bevel=0.06)
    box(root, 'Seeder_Tank', (0, 0.25, 1.75), (1.9, 2.4, 1.25), 'machine_green', bevel=0.16)
    box(root, 'Seeder_TankSplit', (0, 0.25, 1.75), (0.12, 2.4, 1.25), 'deep_blue', bevel=0.03)
    box(root, 'Seeder_Lid', (0, 0.25, 2.44), (2.0, 2.5, 0.16), 'machine_green', bevel=0.06)
    for side in (-1, 1):
        box(root, 'Seeder_LidLatch_%s' % side, (side * 0.72, 0.25, 2.56),
            (0.16, 0.3, 0.12), 'steel', bevel=0.02)
        box(root, 'Seeder_TankBracket_%s' % side, (side * 0.98, 0.25, 1.3),
            (0.14, 2.4, 0.5), 'galvanized', bevel=0.03)
    box(root, 'Seeder_Meter', (0, -1.1, 1.18), (1.15, 0.55, 0.5), 'steel', bevel=0.06)
    cyl(root, 'Seeder_MeterShaft', (0, -1.1, 1.18), (0.18, 0.18, 1.2),
        'galvanized', (0, math.pi / 2, 0), bake=True)
    box(root, 'Seeder_Toolbar', (0, 1.8, 0.58), (4.3, 0.24, 0.26), 'galvanized', bevel=0.02)
    for index in range(-4, 5):
        box(root, 'Seeder_Arm_%d' % index, (index * 0.48, 1.8, 0.42),
            (0.1, 0.5, 0.44), 'deep_blue', bevel=0.02)
        box(root, 'Seeder_Coulter_%d' % index, (index * 0.48, 1.8, 0.24),
            (0.09, 0.42, 0.36), 'steel', bevel=0.02)
        cyl(root, 'Seeder_Tube_%d' % index, (index * 0.48, 1.55, 0.88),
            (0.09, 0.09, 0.9), 'galvanized', (0.42, 0, 0))
    for side in (-1, 1):
        box(root, 'Seeder_MarkerArm_%s' % side, (side * 1.05, 1.7, 0.92),
            (0.12, 1.2, 0.1), 'galvanized', rot=(0, side * 0.24, 0), bevel=0.03)
        cyl(root, 'Seeder_MarkerDisc_%s' % side, (side * 1.55, 2.25, 0.45),
            (0.42, 0.42, 0.08), 'steel', (math.pi / 2, 0, 0), bake=True)
    box(root, 'Seeder_Hitch', (0, -1.55, 0.96), (0.36, 1.1, 0.26), 'galvanized', bevel=0.03)
    cyl(root, 'Seeder_HitchPin', (0, -2.02, 0.96), (0.22, 0.22, 0.2), 'steel')
    wheel(root, 'Wheel_FL', -1.02, 0.6, 0.52, 0.52, 0.26)
    wheel(root, 'Wheel_FR', 1.02, 0.6, 0.52, 0.52, 0.26)
    wheel(root, 'Wheel_RL', -1.02, -0.82, 0.44, 0.44, 0.24)
    wheel(root, 'Wheel_RR', 1.02, -0.82, 0.44, 0.44, 0.24)


def trailer(root):
    box(root, 'Trailer_Chassis', (0, 0, 0.9), (2.15, 4.0, 0.34), 'steel', bevel=0.06)
    box(root, 'Trailer_Floor', (0, 0, 1.12), (2.38, 3.9, 0.3), 'galvanized', bevel=0.08)
    for side in (-1, 1):
        box(root, 'Trailer_Side_%s' % side, (side * 1.14, 0, 1.7),
            (0.16, 3.9, 1.18), 'machine_red', bevel=0.04)
        for rib in (-1.2, 0, 1.2):
            box(root, 'Trailer_Rib_%s_%s' % (side, rib), (side * 1.24, rib, 1.7),
                (0.08, 0.14, 1.1), 'deep_red', bevel=0.02)
        box(root, 'Trailer_Mudguard_%s' % side, (side * 1.2, 1.0, 1.1),
            (0.5, 1.8, 0.14), 'machine_red', bevel=0.06)
    box(root, 'Trailer_Tail', (0, 1.98, 1.7), (2.4, 0.16, 1.18), 'machine_red', bevel=0.04)
    box(root, 'Trailer_Front', (0, -1.98, 1.7), (2.4, 0.16, 1.18), 'machine_red', bevel=0.04)
    box(root, 'Trailer_Load', (0, 0, 1.95), (2.05, 3.6, 0.7), 'silage_yellow', bevel=0.12)
    for index in range(-3, 4):
        sphere(root, 'Trailer_LoadLump_%d' % index, (index * 0.5, 0.35, 2.3),
               (0.46, 0.42, 0.2), 'hay' if index % 2 else 'silage_yellow')
    box(root, 'Trailer_Tarp', (0, -0.9, 2.42), (2.05, 1.5, 0.08),
        'green', rot=(0.08, 0, 0), bevel=0.03)
    box(root, 'Trailer_Hitch', (0, -2.6, 0.85), (0.32, 1.4, 0.24), 'galvanized', bevel=0.03)
    cyl(root, 'Trailer_Coupling', (0, -3.28, 0.85), (0.3, 0.3, 0.18), 'steel')
    for side in (-1, 1):
        box(root, 'Trailer_RearLight_%s' % side, (side * 0.95, 2.08, 1.55),
            (0.2, 0.1, 0.16), 'lamp', bevel=0.02)
    wheel(root, 'Wheel_FL', -1.18, 1.05, 0.48, 0.48, 0.28)
    wheel(root, 'Wheel_FR', 1.18, 1.05, 0.48, 0.48, 0.28)
    wheel(root, 'Wheel_RL', -1.18, -1.12, 0.48, 0.48, 0.28)
    wheel(root, 'Wheel_RR', 1.18, -1.12, 0.48, 0.48, 0.28)


def yard_robot(root):
    box(root, 'Robot_Chassis', (0, 0, 0.38), (1.7, 2.0, 0.28), 'steel', bevel=0.06)
    box(root, 'Robot_Body', (0, 0, 0.72), (1.62, 1.95, 0.66), 'blue', bevel=0.18)
    box(root, 'Robot_Top', (0, -0.18, 1.1), (1.34, 1.3, 0.24), 'deep_blue', bevel=0.1)
    box(root, 'Robot_PanelFront', (0, -1.0, 0.78), (1.2, 0.1, 0.4), 'deep_blue', bevel=0.03)
    box(root, 'Robot_Bumper', (0, -1.12, 0.46), (1.75, 0.18, 0.2), 'steel', bevel=0.04)
    box(root, 'Robot_Brush', (0, -1.32, 0.38), (1.5, 0.18, 0.36), 'aged_wood', bevel=0.03)
    cyl(root, 'Robot_Mast', (0, 0.32, 1.45), (0.15, 0.15, 0.92), 'steel')
    cyl(root, 'Robot_Lidar', (0, 0.32, 1.96), (0.34, 0.34, 0.22), 'steel')
    sphere(root, 'Robot_Sensor', (0, 0.32, 2.12), (0.34, 0.34, 0.34), 'lamp')
    box(root, 'Robot_Camera', (0, -0.72, 1.34), (0.3, 0.22, 0.2), 'dark_wood', bevel=0.03)
    cyl(root, 'Robot_Antenna', (0.55, 0.62, 1.4), (0.06, 0.06, 0.65), 'steel')
    for side in (-1, 1):
        box(root, 'Robot_SidePanel_%s' % side, (side * 0.84, 0, 0.75),
            (0.1, 1.5, 0.4), 'deep_blue', bevel=0.03)
        box(root, 'Robot_StatusLight_%s' % side, (side * 0.7, -0.88, 1.05),
            (0.16, 0.12, 0.12), 'lamp', bevel=0.02)
    for side in (-1, 1):
        for front in (-1, 1):
            wheel(root, 'Wheel_%s%s' % ('F' if front < 0 else 'R', 'L' if side < 0 else 'R'),
                  side * 0.88, front * 0.7, 0.3, 0.3, 0.2)


def barn(root):
    box(root, 'Barn_Foundation', (0, 0, 0.35), (16.6, 12.6, 0.7), 'concrete_grit', bevel=0.06)
    box(root, 'Barn_Body', (0, 0, 3.5), (16, 12, 6.3), 'barn_red', bevel=0.12)
    gable_roof(root, 'Barn_Roof', 0, 0, 6.7, 17.4, 13.4, 'roof_rust')
    for side in (-1, 1):
        box(root, 'Barn_Gutter_%s' % side, (side * 8.7, 0, 6.5),
            (0.32, 13.4, 0.32), 'galvanized', bevel=0.04)
        box(root, 'Barn_Downpipe_%s' % side, (side * 8.7, 6.4, 3.3),
            (0.24, 0.24, 6.6), 'galvanized', bevel=0.03)
    box(root, 'Barn_DoorLeft', (-1.35, 6.13, 2.6), (2.6, 0.18, 4.8), 'dark_wood', bevel=0.06)
    box(root, 'Barn_DoorRight', (1.35, 6.13, 2.6), (2.6, 0.18, 4.8), 'dark_wood', bevel=0.06)
    for side in (-1, 1):
        brace = box(root, 'Barn_DoorBrace_%s' % side, (side * 1.35, 6.26, 2.6),
                    (0.16, 0.1, 5.0), 'aged_wood', bevel=0.02)
        brace.rotation_euler.z = side * 0.72
    box(root, 'Barn_DoorTrack', (0, 6.36, 5.15), (6.0, 0.16, 0.18), 'galvanized', bevel=0.03)
    for side in (-1, 1):
        box(root, 'Barn_WindowFrame_%s' % side, (side * 5.3, 6.15, 3.4),
            (1.9, 0.2, 1.9), 'paint_white', bevel=0.05)
        box(root, 'Barn_Window_%s' % side, (side * 5.3, 6.27, 3.4),
            (1.5, 0.08, 1.5), 'glass', bevel=0.03)
        box(root, 'Barn_WindowBarV_%s' % side, (side * 5.3, 6.34, 3.4),
            (0.08, 0.06, 1.5), 'paint_white', bevel=0.01)
        box(root, 'Barn_WindowBarH_%s' % side, (side * 5.3, 6.34, 3.4),
            (1.5, 0.06, 0.08), 'paint_white', bevel=0.01)
    box(root, 'Barn_Hayloft', (0, 6.15, 8.0), (2.4, 0.18, 1.6), 'dark_wood', bevel=0.05)
    box(root, 'Barn_HayloftBeam', (0, 6.28, 8.8), (2.8, 0.2, 0.18), 'aged_wood', bevel=0.03)
    box(root, 'Barn_Cupola', (0, 0, 10.9), (1.5, 1.5, 1.3), 'aged_wood', bevel=0.08)
    cone(root, 'Barn_CupolaRoof', (0, 0, 11.75), (2.0, 2.0, 0.9), 'roof_rust')
    cone(root, 'Barn_Vent', (-5.4, 0, 9.0), (0.8, 0.8, 0.7), 'galvanized')


def farmhouse(root):
    box(root, 'House_Foundation', (0, 0, 0.35), (11, 9.5, 0.7), 'concrete_grit', bevel=0.06)
    box(root, 'House_Body', (0, 0, 2.55), (10.5, 9, 4.7), 'paint_white', bevel=0.12)
    for side in (-1, 1):
        box(root, 'House_Beam_%s' % side, (side * 5.15, 0, 2.6),
            (0.22, 9.1, 4.8), 'aged_wood', bevel=0.04)
    gable_roof(root, 'House_Roof', 0, 0, 4.95, 11.8, 10.2, 'roof_rust')
    box(root, 'House_Door', (0, 4.62, 1.0), (1.9, 0.18, 2.7), 'dark_wood', bevel=0.06)
    box(root, 'House_DoorKnob', (0.65, 4.76, 1.0), (0.14, 0.12, 0.14), 'lamp', bevel=0.03)
    for side in (-1, 1):
        box(root, 'House_WindowFrame_%s' % side, (side * 3.4, 4.62, 1.9),
            (2.0, 0.2, 1.8), 'aged_wood', bevel=0.05)
        box(root, 'House_Window_%s' % side, (side * 3.4, 4.75, 1.9),
            (1.6, 0.08, 1.4), 'glass', bevel=0.03)
        box(root, 'House_WindowBarV_%s' % side, (side * 3.4, 4.82, 1.9),
            (0.07, 0.06, 1.4), 'aged_wood', bevel=0.01)
        box(root, 'House_WindowBarH_%s' % side, (side * 3.4, 4.82, 1.9),
            (1.6, 0.06, 0.07), 'aged_wood', bevel=0.01)
        box(root, 'House_Shutter_%s' % side, (side * 3.4, 4.7, 3.2),
            (2.1, 0.22, 0.24), 'barn_red', bevel=0.03)
    box(root, 'House_Dormer', (0, -2.4, 6.2), (2.6, 2.2, 1.8), 'paint_white', bevel=0.08)
    box(root, 'House_DormerRoof', (0, -2.4, 7.4), (3.0, 2.6, 0.28), 'roof_rust', bevel=0.05)
    box(root, 'House_Chimney', (3.2, -2.4, 7.0), (1.1, 1.1, 2.8), 'concrete_grit', bevel=0.06)
    box(root, 'House_ChimneyCap', (3.2, -2.4, 8.5), (1.4, 1.4, 0.22), 'concrete_grit', bevel=0.04)
    for side in (-1, 1):
        box(root, 'House_PorchPost_%s' % side, (side * 1.5, 5.3, 1.85),
            (0.18, 0.18, 2.1), 'aged_wood', bevel=0.03)
    box(root, 'House_PorchRoof', (0, 5.3, 2.85), (3.8, 1.9, 0.22), 'roof_rust', bevel=0.05)
    box(root, 'House_Step', (0, 5.8, 0.75), (2.6, 1.0, 0.18), 'concrete_grit', bevel=0.03)


def silo(root):
    cyl(root, 'Silo_Body', (0, 0, 5.8), (4.8, 4.8, 11.6), 'galvanized')
    cone(root, 'Silo_Roof', (0, 0, 12.5), (5.3, 5.3, 2.2), 'roof_rust')
    for height in (2.4, 4.8, 7.2, 9.6):
        cyl(root, 'Silo_Band_%.1f' % height, (0, 0, height), (4.94, 4.94, 0.18), 'steel')
    for step in range(11):
        box(root, 'Silo_Rung_%d' % step, (-2.46, 0.12, 0.9 + step * 1.05),
            (0.16, 0.85, 0.09), 'galvanized', bevel=0.01)
    for side in (-1, 1):
        box(root, 'Silo_LadderRail_%s' % side, (-2.46, 0.12 + side * 0.36, 6.0),
            (0.1, 0.1, 11.0), 'galvanized', bevel=0.02)
    box(root, 'Silo_Door', (-2.4, 0.0, 1.3), (0.12, 1.3, 2.2), 'dark_wood', bevel=0.04)
    cyl(root, 'Silo_Vent', (0, 0, 13.8), (0.5, 0.5, 0.5), 'galvanized')


def bunker_silo(root):
    box(root, 'Bunker_Floor', (0, 0, 0.12), (16, 9, 0.24), 'concrete_grit', bevel=0.04)
    box(root, 'Bunker_WallBack', (0, -4.4, 1.4), (16, 0.5, 2.6), 'concrete_grit', bevel=0.05)
    box(root, 'Bunker_WallFront', (0, 4.4, 1.4), (16, 0.5, 2.6), 'concrete_grit', bevel=0.05)
    for side in (-1, 1):
        box(root, 'Bunker_WallSide_%s' % side, (side * 7.75, 0, 1.4),
            (0.5, 9, 2.6), 'concrete_grit', bevel=0.05)
    sphere(root, 'Bunker_Silage', (0, 0, 2.45), (14.4, 7.8, 2.5), 'silage_yellow')
    for offset in (-4.5, -2.5, -0.5, 1.5, 3.5):
        box(root, 'Bunker_Track_%s' % offset, (offset, 0, 3.78),
            (0.9, 0.16, 0.05), 'dark_wood', bevel=0.01)
    box(root, 'Bunker_Sheet', (0, 0, 4.5), (14.0, 7.4, 0.08), 'galvanized', bevel=0.02)
    cyl(root, 'Bunker_LightPole', (7.0, -3.6, 3.6), (0.18, 0.18, 6.6), 'galvanized')
    box(root, 'Bunker_LightHead', (7.0, -3.2, 7.0), (1.1, 0.5, 0.3), 'lamp', bevel=0.05)


def windmill(root):
    cone(root, 'Windmill_Tower', (0, 0, 5.2), (3.6, 3.6, 10.4), 'aged_wood')
    for height in (2.6, 5.2, 7.8):
        cyl(root, 'Windmill_Band_%s' % height, (0, 0, height), (2.9, 2.9, 0.16), 'galvanized')
    cone(root, 'Windmill_Cap', (0, 0, 11.0), (3.9, 3.9, 2.0), 'roof_rust')
    box(root, 'Windmill_Door', (0, 1.68, 1.2), (1.2, 0.18, 2.2), 'dark_wood', bevel=0.05)
    rotor = bpy.data.objects.new('WindmillRotor', None)
    bpy.context.collection.objects.link(rotor)
    rotor.parent = root
    rotor.location = (0, 2.0, 10.2)
    for index in range(4):
        arm = bpy.data.objects.new('WindmillArm_%d' % index, None)
        bpy.context.collection.objects.link(arm)
        arm.parent = rotor
        arm.rotation_euler = (0.0, index * math.pi / 2.0, 0.0)
        box(arm, 'WindmillBlade_%d' % index, (0, 0, 3.6),
            (0.85, 0.16, 6.6), 'paint_white', bevel=0.04)
        for rib in (1.4, 3.2, 5.0):
            box(arm, 'WindmillRib_%d_%s' % (index, rib), (0, 0.1, rib),
                (0.8, 0.06, 0.08), 'aged_wood', bevel=0.01)


def cow_barn(root):
    box(root, 'CowBarn_Floor', (0, 0, 0.16), (18, 11, 0.32), 'concrete_grit', bevel=0.04)
    gable_roof(root, 'CowBarn_Roof', 0, 0, 4.7, 19.5, 12.5, 'roof_rust')
    for x in (-8.4, -4.2, 0, 4.2, 8.4):
        for y in (-5.0, 5.0):
            box(root, 'CowBarn_Post_%s_%s' % (x, y), (x, y, 2.3),
                (0.34, 0.34, 4.5), 'aged_wood', bevel=0.04)
    box(root, 'CowBarn_FeedRail', (0, -3.4, 1.1), (17, 0.3, 0.35), 'aged_wood', bevel=0.04)
    box(root, 'CowBarn_BackRail', (0, 3.8, 1.1), (17, 0.3, 0.35), 'aged_wood', bevel=0.04)
    box(root, 'CowBarn_Trough', (0, -4.1, 0.55), (16, 1.0, 0.75), 'concrete_grit', bevel=0.06)
    box(root, 'CowBarn_Water', (0, -4.1, 0.95), (15.4, 0.7, 0.12), 'glass', bevel=0.02)
    cyl(root, 'CowBarn_Tank', (7.0, 4.0, 1.2), (1.6, 1.6, 2.0), 'galvanized')


def cow(root):
    sphere(root, 'Cow_Body', (0, 0, 1.15), (2.0, 1.0, 1.05), 'cow_white')
    sphere(root, 'Cow_Patch_A', (-0.5, -0.36, 1.35), (0.72, 0.72, 0.4), 'cow_black')
    sphere(root, 'Cow_Patch_B', (0.55, 0.34, 1.0), (0.62, 0.62, 0.38), 'cow_black')
    sphere(root, 'Cow_Neck', (0, -0.72, 1.32), (0.62, 0.52, 0.62), 'cow_white')
    sphere(root, 'Cow_Head', (0, -1.06, 1.4), (0.7, 0.58, 0.6), 'cow_white')
    sphere(root, 'Cow_Muzzle', (0, -1.42, 1.28), (0.46, 0.3, 0.34), 'pink')
    for side in (-1, 1):
        sphere(root, 'Cow_Ear_%s' % side, (side * 0.42, -1.06, 1.66),
               (0.28, 0.16, 0.2), 'cow_black')
        for front in (-1, 1):
            box(root, 'Cow_Leg_%s_%s' % (side, front),
                (side * 0.5, front * 0.32, 0.46), (0.22, 0.22, 0.9),
                'cow_black', bevel=0.05)
    sphere(root, 'Cow_Udder', (0, 0.2, 0.62), (0.62, 0.46, 0.42), 'pink')
    box(root, 'Cow_Tail', (0, 0.72, 1.0), (0.12, 0.6, 0.12), 'cow_black', bevel=0.03)


def hay_bale(root):
    cyl(root, 'HayBale_Roll', (0, 0, 0.62), (1.5, 1.5, 1.24), 'hay',
        (0, math.pi / 2, 0), bake=True)
    for side in (-1, 1):
        cyl(root, 'HayBale_Ring_%s' % side, (side * 0.63, 0, 0.62),
            (1.54, 1.54, 0.07), 'dark_wood', (0, math.pi / 2, 0), bake=True)


def flower_strip(root):
    box(root, 'FlowerBed_Soil', (0, 0, 0.12), (6.0, 1.6, 0.24), 'dark_wood', bevel=0.05)
    positions = [(-2.2, 0.3), (-1.3, -0.3), (-0.4, 0.3), (0.5, -0.3),
                 (1.4, 0.3), (2.3, -0.3)]
    for index, (x, y) in enumerate(positions):
        cyl(root, 'Flower_Stem_%d' % index, (x, y, 0.5), (0.09, 0.09, 0.75), 'machine_green')
        sphere(root, 'Flower_Head_%d' % index, (x, y, 0.95),
               (0.34, 0.34, 0.26), 'flower' if index % 2 == 0 else 'lamp')


def truck(root):
    box(root, 'Truck_Chassis', (0, 0, 0.95), (2.05, 4.3, 0.75), 'machine_yellow', bevel=0.14)
    box(root, 'Truck_Engine', (0, -1.2, 1.28), (1.65, 1.3, 0.75), 'steel', bevel=0.08)
    box(root, 'Truck_Cab', (0, -1.1, 1.92), (1.94, 1.75, 1.32), 'paint_white', bevel=0.14)
    box(root, 'Truck_Window', (0, -2.0, 2.02), (1.6, 0.08, 0.8), 'glass', bevel=0.03)
    for side in (-1, 1):
        box(root, 'Truck_SideWindow_%s' % side, (side * 0.99, -1.0, 2.04),
            (0.07, 1.1, 0.72), 'glass', bevel=0.02)
        box(root, 'Truck_DoorHandle_%s' % side, (side * 1.02, -1.3, 1.62),
            (0.08, 0.3, 0.07), 'steel', bevel=0.01)
        box(root, 'Truck_Step_%s' % side, (side * 1.08, -1.35, 0.75),
            (0.42, 0.7, 0.1), 'galvanized', bevel=0.02)
        box(root, 'Truck_MirrorArm_%s' % side, (side * 1.08, -1.85, 2.35),
            (0.4, 0.08, 0.08), 'steel', bevel=0.01)
        box(root, 'Truck_Mirror_%s' % side, (side * 1.32, -1.85, 2.4),
            (0.16, 0.28, 0.24), 'glass', bevel=0.03)
        sphere(root, 'Truck_Headlight_%s' % side, (side * 0.72, -2.12, 1.55),
               (0.28, 0.16, 0.24), 'lamp')
        box(root, 'Truck_RearLight_%s' % side, (side * 0.9, 2.28, 1.35),
            (0.2, 0.1, 0.16), 'lamp', bevel=0.02)
    box(root, 'Truck_Grille', (0, -2.14, 1.3), (1.4, 0.12, 0.55), 'galvanized', bevel=0.03)
    for index in range(-2, 3):
        box(root, 'Truck_GrilleBar_%d' % index, (index * 0.26, -2.22, 1.3),
            (0.07, 0.06, 0.48), 'steel', bevel=0.01)
    box(root, 'Truck_Bumper', (0, -2.24, 0.82), (2.1, 0.22, 0.28), 'steel', bevel=0.05)
    cyl(root, 'Truck_Exhaust', (0.78, -1.5, 2.45), (0.14, 0.14, 1.4), 'steel')
    box(root, 'Truck_Beacon', (0.55, -0.6, 2.7), (0.2, 0.2, 0.2), 'lamp', bevel=0.04)
    box(root, 'Truck_Bed', (0, 0.95, 1.48), (2.1, 2.4, 0.44), 'machine_yellow', bevel=0.1)
    for side in (-1, 1):
        box(root, 'Truck_BedSide_%s' % side, (side * 0.99, 0.95, 1.83),
            (0.12, 2.4, 0.75), 'machine_yellow', bevel=0.04)
        for rib in (-0.4, 0.4):
            box(root, 'Truck_BedRib_%s_%s' % (side, rib), (side * 1.06, 0.95 + rib, 1.83),
                (0.07, 0.12, 0.7), 'deep_red', bevel=0.02)
    box(root, 'Truck_Tailgate', (0, 2.18, 1.83), (2.1, 0.12, 0.75), 'machine_yellow', bevel=0.04)
    for index in range(-2, 3):
        cyl(root, 'Truck_Bale_%d' % index, (index * 0.38, 1.05, 2.05),
            (0.62, 0.62, 0.68), 'hay', (0, math.pi / 2, 0), bake=True)
    wheel(root, 'Wheel_FL', -1.03, -1.4, 0.5, 0.5, 0.3)
    wheel(root, 'Wheel_FR', 1.03, -1.4, 0.5, 0.5, 0.3)
    wheel(root, 'Wheel_RL', -1.03, 1.3, 0.5, 0.5, 0.3)
    wheel(root, 'Wheel_RR', 1.03, 1.3, 0.5, 0.5, 0.3)


def hauler(root):
    box(root, 'Hauler_Chassis', (0, 0.2, 1.0), (2.15, 5.6, 0.72), 'machine_yellow', bevel=0.12)
    box(root, 'Hauler_Engine', (0, -2.5, 1.3), (1.8, 1.0, 0.8), 'steel', bevel=0.08)
    box(root, 'Hauler_Cab', (0, -1.95, 2.02), (2.02, 1.85, 1.52), 'paint_white', bevel=0.14)
    box(root, 'Hauler_Window', (0, -2.9, 2.12), (1.64, 0.08, 0.84), 'glass', bevel=0.03)
    for side in (-1, 1):
        box(root, 'Hauler_SideWindow_%s' % side, (side * 1.03, -1.85, 2.16),
            (0.07, 1.2, 0.78), 'glass', bevel=0.02)
        box(root, 'Hauler_MirrorArm_%s' % side, (side * 1.1, -2.6, 2.5),
            (0.44, 0.08, 0.08), 'steel', bevel=0.01)
        box(root, 'Hauler_Mirror_%s' % side, (side * 1.36, -2.6, 2.56),
            (0.16, 0.3, 0.24), 'glass', bevel=0.03)
        box(root, 'Hauler_Step_%s' % side, (side * 1.12, -2.4, 0.85),
            (0.46, 0.7, 0.1), 'galvanized', bevel=0.02)
        box(root, 'Hauler_Fender_%s' % side, (side * 1.12, -2.0, 1.05),
            (0.5, 1.5, 0.14), 'machine_yellow', bevel=0.05)
        sphere(root, 'Hauler_Headlight_%s' % side, (side * 0.72, -3.05, 1.4),
               (0.28, 0.16, 0.24), 'lamp')
    box(root, 'Hauler_Grille', (0, -3.06, 1.38), (1.5, 0.12, 0.58), 'galvanized', bevel=0.03)
    for index in range(-2, 3):
        box(root, 'Hauler_GrilleBar_%d' % index, (index * 0.28, -3.14, 1.38),
            (0.07, 0.06, 0.5), 'steel', bevel=0.01)
    cyl(root, 'Hauler_Exhaust', (0.8, -2.6, 2.55), (0.15, 0.15, 1.5), 'steel')
    box(root, 'Hauler_Beacon', (0.55, -1.4, 2.95), (0.2, 0.2, 0.2), 'lamp', bevel=0.04)
    box(root, 'Hauler_CabRoof', (0, -1.95, 2.86), (2.2, 2.0, 0.16), 'machine_yellow', bevel=0.06)
    box(root, 'Hauler_Bed', (0, 0.8, 1.52), (2.25, 3.8, 0.52), 'galvanized', bevel=0.1)
    for side in (-1, 1):
        box(root, 'Hauler_Side_%s' % side, (side * 1.1, 0.8, 2.08),
            (0.14, 3.8, 1.25), 'machine_red', bevel=0.04)
        for rib in (-1.1, 0, 1.1):
            box(root, 'Hauler_Rib_%s_%s' % (side, rib), (side * 1.19, 0.8 + rib, 2.08),
                (0.08, 0.14, 1.15), 'deep_red', bevel=0.02)
    box(root, 'Hauler_Tail', (0, 2.75, 2.08), (2.25, 0.14, 1.25), 'machine_red', bevel=0.04)
    box(root, 'Hauler_Load', (0, 0.8, 2.12), (2.0, 3.5, 0.72), 'silage_yellow', bevel=0.12)
    for index in range(-2, 3):
        sphere(root, 'Hauler_LoadLump_%d' % index, (index * 0.62, 1.2, 2.48),
               (0.5, 0.44, 0.2), 'hay' if index % 2 else 'silage_yellow')
    box(root, 'Hauler_Ramp', (0, 2.95, 0.95), (2.0, 0.5, 0.18),
        'steel', rot=(0.5, 0, 0), bevel=0.04)
    for side in (-1, 1):
        box(root, 'Hauler_RearLight_%s' % side, (side * 0.95, 2.84, 1.72),
            (0.2, 0.1, 0.16), 'lamp', bevel=0.02)
    wheel(root, 'Wheel_FL', -1.08, -2.25, 0.52, 0.52, 0.3)
    wheel(root, 'Wheel_FR', 1.08, -2.25, 0.52, 0.52, 0.3)
    wheel(root, 'Wheel_RL', -1.08, 1.55, 0.56, 0.56, 0.32)
    wheel(root, 'Wheel_RR', 1.08, 1.55, 0.56, 0.56, 0.32)


def chopper(root):
    box(root, 'Chopper_Chassis', (0, 0, 1.0), (2.25, 3.9, 0.75), 'steel', bevel=0.12)
    box(root, 'Chopper_Body', (0, 0.05, 1.6), (2.3, 3.8, 1.7), 'machine_red', bevel=0.16)
    box(root, 'Chopper_Engine', (0, 1.35, 2.55), (2.0, 1.35, 0.95), 'machine_red', bevel=0.12)
    box(root, 'Chopper_EngineGrille', (0, 2.05, 2.5), (1.5, 0.12, 0.65),
        'galvanized', bevel=0.03)
    glazed_cab(root, 'Chopper', -0.1, -1.05, 2.2, 1.74, 1.55, 1.5, 'paint_white')
    box(root, 'Chopper_Header', (0, -2.85, 0.92), (4.9, 0.95, 0.48),
        'machine_yellow', bevel=0.07)
    box(root, 'Chopper_HeaderBack', (0, -2.32, 1.15), (4.6, 0.3, 0.65),
        'machine_yellow', bevel=0.05)
    for index in range(-5, 6):
        cone(root, 'Chopper_Snout_%d' % index, (index * 0.44, -3.45, 0.88),
             (0.34, 0.34, 0.85), 'machine_yellow', (math.pi / 2, 0, 0))
        box(root, 'Chopper_Tooth_%d' % index, (index * 0.44, -3.15, 0.92),
            (0.1, 0.7, 0.5), 'galvanized', bevel=0.02)
    cyl(root, 'Chopper_Reel', (0, -3.0, 1.58), (4.6, 0.26, 0.26),
        'galvanized', (0, math.pi / 2, 0), bake=True)
    for index in range(-4, 5):
        box(root, 'Chopper_ReelBat_%d' % index, (index * 0.52, -3.0, 1.9),
            (0.09, 0.14, 0.62), 'dark_wood', bevel=0.01)
    box(root, 'Chopper_FeederHouse', (0, -2.05, 1.5), (1.6, 1.05, 0.95),
        'machine_red', bevel=0.08)
    cyl(root, 'Chopper_Spout', (0.85, 0.45, 3.62), (0.52, 0.52, 3.1),
        'machine_red', (0.34, 0, -0.34))
    cyl(root, 'Chopper_SpoutJoint', (0.42, 0.05, 2.62), (0.62, 0.62, 0.6),
        'deep_red')
    box(root, 'Chopper_SpoutTip', (1.48, 1.0, 4.9), (0.85, 0.65, 0.32),
        'galvanized', bevel=0.05)
    box(root, 'Chopper_Beacon', (-0.6, 1.2, 4.02), (0.2, 0.2, 0.2), 'lamp', bevel=0.04)
    for side in (-1, 1):
        box(root, 'Chopper_MirrorArm_%s' % side, (side * 0.95, -0.7, 3.05),
            (0.42, 0.08, 0.08), 'steel', bevel=0.01)
        box(root, 'Chopper_Mirror_%s' % side, (side * 1.2, -0.7, 3.1),
            (0.16, 0.28, 0.24), 'glass', bevel=0.03)
        for step, step_z in enumerate((0.65, 1.05, 1.45)):
            box(root, 'Chopper_Step_%s_%d' % (side, step), (side * 1.15, -0.5, step_z),
                (0.42, 0.6, 0.1), 'galvanized', bevel=0.02)
        box(root, 'Chopper_Fender_%s' % side, (side * 1.18, 1.15, 1.62),
            (0.6, 2.0, 0.16), 'machine_red', bevel=0.07)
        box(root, 'Chopper_RearLight_%s' % side, (side * 0.85, 1.98, 1.55),
            (0.2, 0.1, 0.16), 'lamp', bevel=0.02)
    wheel(root, 'Wheel_FL', -1.12, -1.05, 0.5, 0.5, 0.32)
    wheel(root, 'Wheel_FR', 1.12, -1.05, 0.5, 0.5, 0.32)
    wheel(root, 'Wheel_RL', -1.28, 1.15, 0.88, 0.88, 0.44)
    wheel(root, 'Wheel_RR', 1.28, 1.15, 0.88, 0.88, 0.44)


MODELS = [
    ('Tractor', tractor),
    ('Harvester', harvester),
    ('Seeder', seeder),
    ('Trailer', trailer),
    ('YardRobot', yard_robot),
    ('Barn', barn),
    ('Farmhouse', farmhouse),
    ('Silo', silo),
    ('BunkerSilo', bunker_silo),
    ('Windmill', windmill),
    ('CowBarn', cow_barn),
    ('Cow', cow),
    ('HayBale', hay_bale),
    ('FlowerStrip', flower_strip),
    ('Truck', truck),
    ('Hauler', hauler),
    ('Chopper', chopper),
]


def main():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)

    for index, (name, builder) in enumerate(MODELS):
        root = new_root(name, index)
        builder(root)

    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = os.path.join(os.getcwd(), 'public', 'models', 'farm.glb')
    if '--out' in args:
        out = args[args.index('--out') + 1]
    os.makedirs(os.path.dirname(out), exist_ok=True)

    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format='GLB',
        export_apply=True,
        export_cameras=False,
        export_lights=False,
        export_yup=True,
    )
    print('FARMTIK_GLB_OK', out, os.path.getsize(out))


if __name__ == '__main__':
    main()
