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
}

_MATERIALS = {}


def material(name):
    if name in _MATERIALS:
        return _MATERIALS[name]
    hex_color, metallic, roughness = PALETTE[name]
    mat = bpy.data.materials.new('mat_' + name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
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


def gable_roof(root, name, cx, cy, z, width, length, mat='roof'):
    """Two sloped panels meeting at a ridge running along Y."""
    half = width / 2.0
    rise = width * 0.22
    slope = math.atan2(rise, half)
    panel = math.hypot(half, rise) + 0.4
    angle = slope if False else slope
    left = box(root, name + '_Left', (cx - half / 2, cy, z + rise / 2),
               (panel, length, 0.36), mat, rot=(0.0, angle, 0.0), bevel=0.03)
    right = box(root, name + '_Right', (cx + half / 2, cy, z + rise / 2),
                (panel, length, 0.36), mat, rot=(0.0, -angle, 0.0), bevel=0.03)
    return left, right


def tractor(root):
    box(root, 'Tractor_Chassis', (0, 0, 0.82), (1.9, 3.3, 0.6), 'red', bevel=0.12)
    box(root, 'Tractor_Hood', (0, -1.05, 1.28), (1.68, 1.5, 0.92), 'red', bevel=0.14)
    box(root, 'Tractor_Grille', (0, -1.83, 1.26), (1.35, 0.1, 0.6), 'steel', bevel=0.03)
    box(root, 'Tractor_Cabin', (0, 0.55, 2.02), (1.9, 1.85, 1.62), 'deep_red', bevel=0.16)
    box(root, 'Tractor_WindowFront', (0, -0.4, 2.12), (1.62, 0.08, 1.12), 'glass', bevel=0.02)
    for side in (-1, 1):
        box(root, 'Tractor_WindowSide_%s' % side, (side * 0.97, 0.55, 2.16),
            (0.06, 1.42, 1.04), 'glass', bevel=0.02)
    box(root, 'Tractor_Roof', (0, 0.58, 2.94), (2.15, 2.0, 0.18), 'red', bevel=0.08)
    cyl(root, 'Tractor_Exhaust', (0.6, -1.42, 2.0), (0.16, 0.16, 1.5), 'steel')
    for side in (-1, 1):
        sphere(root, 'Tractor_Headlight_%s' % side, (side * 0.58, -1.86, 1.62),
               (0.3, 0.16, 0.3), 'lamp')
    wheel(root, 'Wheel_FL', -0.95, -1.25, 0.48, 0.46, 0.3)
    wheel(root, 'Wheel_FR', 0.95, -1.25, 0.48, 0.46, 0.3)
    wheel(root, 'Wheel_RL', -1.05, 1.15, 0.74, 0.74, 0.38)
    wheel(root, 'Wheel_RR', 1.05, 1.15, 0.74, 0.74, 0.38)


def harvester(root):
    box(root, 'Harvester_Body', (0, -0.2, 1.5), (2.2, 3.4, 1.7), 'yellow', bevel=0.16)
    box(root, 'Harvester_Tank', (0, 0.7, 2.6), (2.05, 2.1, 0.9), 'yellow', bevel=0.12)
    box(root, 'Harvester_Cabin', (-0.35, -1.15, 2.8), (1.5, 1.25, 1.3), 'glass', bevel=0.12)
    box(root, 'Harvester_CabinRoof', (-0.35, -1.15, 3.5), (1.7, 1.45, 0.16), 'deep_blue', bevel=0.05)
    box(root, 'Harvester_Header', (0, -2.7, 0.9), (4.6, 0.9, 0.35), 'cream', bevel=0.06)
    for i in range(-4, 5):
        box(root, 'Harvester_Tooth_%d' % i, (i * 0.52, -3.1, 0.95),
            (0.1, 0.7, 0.5), 'steel', bevel=0.02)
    cyl(root, 'Harvester_Reel', (0, -2.85, 1.5), (4.4, 0.24, 0.24),
        'steel', (0, math.pi / 2, 0), bake=True)
    wheel(root, 'Wheel_FL', -1.05, -1.0, 0.45, 0.44, 0.28)
    wheel(root, 'Wheel_FR', 1.05, -1.0, 0.45, 0.44, 0.28)
    wheel(root, 'Wheel_RL', -1.25, 0.95, 0.88, 0.88, 0.44)
    wheel(root, 'Wheel_RR', 1.25, 0.95, 0.88, 0.88, 0.44)


def seeder(root):
    box(root, 'Seeder_Tank', (0, 0.35, 1.55), (1.85, 2.3, 1.15), 'green', bevel=0.16)
    box(root, 'Seeder_Lid', (0, 0.35, 2.2), (1.95, 2.4, 0.16), 'lime', bevel=0.06)
    box(root, 'Seeder_Frame', (0, 0, 0.72), (2.0, 2.6, 0.35), 'steel', bevel=0.06)
    box(root, 'Seeder_Toolbar', (0, 1.75, 0.5), (4.2, 0.22, 0.24), 'steel', bevel=0.02)
    for i in range(-4, 5):
        box(root, 'Seeder_Coulter_%d' % i, (i * 0.48, 1.75, 0.28),
            (0.09, 0.42, 0.36), 'lime', bevel=0.02)
    box(root, 'Seeder_Hitch', (0, -1.45, 0.9), (0.34, 1.0, 0.24), 'steel', bevel=0.03)
    wheel(root, 'Wheel_FL', -1.0, 0.55, 0.5, 0.5, 0.26)
    wheel(root, 'Wheel_FR', 1.0, 0.55, 0.5, 0.5, 0.26)
    wheel(root, 'Wheel_RL', -1.0, -0.7, 0.42, 0.42, 0.24)
    wheel(root, 'Wheel_RR', 1.0, -0.7, 0.42, 0.42, 0.24)


def trailer(root):
    box(root, 'Trailer_Floor', (0, 0, 1.05), (2.35, 3.8, 0.3), 'steel', bevel=0.08)
    for side in (-1, 1):
        box(root, 'Trailer_Side_%s' % side, (side * 1.12, 0, 1.55),
            (0.16, 3.8, 0.95), 'steel', bevel=0.04)
    box(root, 'Trailer_Tail', (0, 1.86, 1.55), (2.35, 0.16, 0.95), 'steel', bevel=0.04)
    box(root, 'Trailer_Front', (0, -1.86, 1.55), (2.35, 0.16, 0.95), 'steel', bevel=0.04)
    box(root, 'Trailer_Hitch', (0, -2.5, 0.85), (0.3, 1.3, 0.22), 'steel', bevel=0.03)
    wheel(root, 'Wheel_FL', -1.15, 1.0, 0.46, 0.46, 0.28)
    wheel(root, 'Wheel_FR', 1.15, 1.0, 0.46, 0.46, 0.28)
    wheel(root, 'Wheel_RL', -1.15, -1.05, 0.46, 0.46, 0.28)
    wheel(root, 'Wheel_RR', 1.15, -1.05, 0.46, 0.46, 0.28)


def yard_robot(root):
    box(root, 'Robot_Body', (0, 0, 0.62), (1.6, 1.9, 0.62), 'blue', bevel=0.18)
    box(root, 'Robot_Top', (0, -0.15, 1.02), (1.3, 1.25, 0.22), 'deep_blue', bevel=0.1)
    cyl(root, 'Robot_Mast', (0, 0.3, 1.3), (0.14, 0.14, 0.85), 'steel')
    sphere(root, 'Robot_Sensor', (0, 0.3, 1.78), (0.34, 0.34, 0.34), 'lamp')
    for side in (-1, 1):
        for front in (-1, 1):
            wheel(root, 'Wheel_%s%s' % ('F' if front < 0 else 'R', 'L' if side < 0 else 'R'),
                  side * 0.88, front * 0.7, 0.3, 0.3, 0.2)


def barn(root):
    box(root, 'Barn_Body', (0, 0, 3.2), (16, 12, 6.4), 'red', bevel=0.12)
    gable_roof(root, 'Barn_Roof', 0, 0, 6.4, 17.2, 13.2)
    box(root, 'Barn_Door', (0, 6.08, 2.4), (5.2, 0.18, 4.6), 'wood_dark', bevel=0.08)
    box(root, 'Barn_DoorTrim', (0, 6.2, 4.78), (5.6, 0.2, 0.22), 'white', bevel=0.03)
    for side in (-1, 1):
        box(root, 'Barn_Window_%s' % side, (side * 5.2, 6.08, 3.6),
            (1.7, 0.16, 1.7), 'cream', bevel=0.06)
    box(root, 'Barn_Hayloft', (0, 6.1, 7.2), (2.2, 0.18, 1.4), 'wood_dark', bevel=0.04)
    box(root, 'Barn_Cupola', (0, 0, 8.7), (1.5, 1.5, 1.3), 'cream', bevel=0.08)
    cone(root, 'Barn_CupolaRoof', (0, 0, 9.55), (2.0, 2.0, 0.9), 'roof')


def farmhouse(root):
    box(root, 'House_Body', (0, 0, 2.4), (10.5, 9, 4.8), 'cream', bevel=0.14)
    gable_roof(root, 'House_Roof', 0, 0, 4.8, 11.6, 10)
    box(root, 'House_Door', (0, 4.58, 1.0), (1.9, 0.16, 2.7), 'wood_dark', bevel=0.06)
    for side in (-1, 1):
        box(root, 'House_Window_%s' % side, (side * 3.4, 4.58, 1.8),
            (1.8, 0.16, 1.6), 'glass', bevel=0.06)
        box(root, 'House_Shutter_%s' % side, (side * 3.4, 4.6, 3.1),
            (2.0, 0.2, 0.22), 'deep_red', bevel=0.03)
    box(root, 'House_Chimney', (3.2, -2.2, 6.5), (1.1, 1.1, 2.6), 'concrete', bevel=0.06)
    box(root, 'House_Porch', (0, 5.3, 1.2), (3.2, 1.5, 0.22), 'wood', bevel=0.05)


def silo(root):
    cyl(root, 'Silo_Body', (0, 0, 5.6), (4.8, 4.8, 11.2), 'cream')
    cone(root, 'Silo_Roof', (0, 0, 12.3), (5.3, 5.3, 2.2), 'roof')
    for height in (3.2, 6.4, 9.6):
        cyl(root, 'Silo_Band_%.1f' % height, (0, 0, height), (4.94, 4.94, 0.22), 'steel')
    for step in range(10):
        box(root, 'Silo_Rung_%d' % step, (-2.45, 0.1, 1.0 + step * 1.05),
            (0.18, 0.9, 0.1), 'steel', bevel=0.01)


def bunker_silo(root):
    box(root, 'Bunker_Floor', (0, 0, 0.12), (16, 9, 0.24), 'concrete', bevel=0.04)
    box(root, 'Bunker_WallBack', (0, -4.4, 1.35), (16, 0.5, 2.5), 'concrete', bevel=0.05)
    box(root, 'Bunker_WallFront', (0, 4.4, 1.35), (16, 0.5, 2.5), 'concrete', bevel=0.05)
    for side in (-1, 1):
        box(root, 'Bunker_WallSide_%s' % side, (side * 7.75, 0, 1.35),
            (0.5, 9, 2.5), 'concrete', bevel=0.05)
    sphere(root, 'Bunker_Silage', (0, 0, 2.3), (14.4, 7.8, 2.4), 'silage')
    cyl(root, 'Bunker_LightPole', (7.0, -3.6, 3.5), (0.18, 0.18, 6.4), 'steel')
    box(root, 'Bunker_LightHead', (7.0, -3.2, 6.8), (1.1, 0.5, 0.3), 'lamp', bevel=0.05)


def windmill(root):
    cone(root, 'Windmill_Tower', (0, 0, 5.0), (3.6, 3.6, 10), 'cream')
    cone(root, 'Windmill_Cap', (0, 0, 10.9), (3.9, 3.9, 2.0), 'roof')
    box(root, 'Windmill_Door', (0, 1.62, 1.2), (1.2, 0.18, 2.2), 'wood_dark', bevel=0.05)
    rotor = bpy.data.objects.new('WindmillRotor', None)
    bpy.context.collection.objects.link(rotor)
    rotor.parent = root
    rotor.location = (0, 2.0, 10.0)
    for index in range(4):
        arm = bpy.data.objects.new('WindmillArm_%d' % index, None)
        bpy.context.collection.objects.link(arm)
        arm.parent = rotor
        arm.rotation_euler = (0.0, index * math.pi / 2.0, 0.0)
        blade = box(arm, 'WindmillBlade_%d' % index, (0, 0, 3.5),
                    (0.75, 0.16, 6.4), 'white', bevel=0.04)
        blade.parent = arm
        blade.location = (0, 0, 3.5)


def cow_barn(root):
    box(root, 'CowBarn_Floor', (0, 0, 0.14), (18, 11, 0.28), 'concrete', bevel=0.04)
    box(root, 'CowBarn_Roof', (0, 0, 4.6), (19.5, 12.5, 0.5), 'roof', bevel=0.06)
    for x in (-8.4, -4.2, 0, 4.2, 8.4):
        for y in (-5.0, 5.0):
            box(root, 'CowBarn_Post_%s_%s' % (x, y), (x, y, 2.25),
                (0.34, 0.34, 4.4), 'wood_dark', bevel=0.04)
    box(root, 'CowBarn_FeedRail', (0, -3.4, 1.1), (17, 0.3, 0.35), 'wood', bevel=0.04)
    box(root, 'CowBarn_BackRail', (0, 3.8, 1.1), (17, 0.3, 0.35), 'wood', bevel=0.04)


def cow(root):
    box(root, 'Cow_Body', (0, 0, 1.05), (1.9, 0.95, 0.95), 'cow_white', bevel=0.22)
    box(root, 'Cow_Patch_A', (-0.45, -0.49, 1.22), (0.7, 0.08, 0.62), 'cow_black', bevel=0.06)
    box(root, 'Cow_Patch_B', (0.52, 0.49, 0.92), (0.6, 0.08, 0.52), 'cow_black', bevel=0.06)
    box(root, 'Cow_Head', (0, -0.82, 1.36), (0.72, 0.6, 0.68), 'cow_white', bevel=0.16)
    box(root, 'Cow_Muzzle', (0, -1.12, 1.24), (0.5, 0.18, 0.38), 'pink', bevel=0.1)
    for side in (-1, 1):
        box(root, 'Cow_Ear_%s' % side, (side * 0.45, -0.82, 1.62),
            (0.28, 0.16, 0.18), 'cow_black', bevel=0.05)
        for front in (-1, 1):
            box(root, 'Cow_Leg_%s_%s' % (side, front),
                (side * 0.55, front * 0.3, 0.42), (0.22, 0.22, 0.85),
                'cow_black', bevel=0.05)
    box(root, 'Cow_Udder', (0, 0.18, 0.62), (0.6, 0.42, 0.4), 'pink', bevel=0.14)
    box(root, 'Cow_Tail', (0, 0.62, 0.95), (0.12, 0.5, 0.12), 'cow_black', bevel=0.03)


def hay_bale(root):
    cyl(root, 'HayBale_Roll', (0, 0, 0.62), (1.5, 1.5, 1.24), 'hay',
        (0, math.pi / 2, 0), bake=True)
    for side in (-1, 1):
        cyl(root, 'HayBale_Ring_%s' % side, (side * 0.63, 0, 0.62),
            (1.54, 1.54, 0.07), 'wood_dark', (0, math.pi / 2, 0), bake=True)


def flower_strip(root):
    box(root, 'FlowerBed_Soil', (0, 0, 0.12), (6.0, 1.6, 0.24), 'wood_dark', bevel=0.05)
    positions = [(-2.2, 0.3), (-1.3, -0.3), (-0.4, 0.3), (0.5, -0.3),
                 (1.4, 0.3), (2.3, -0.3)]
    for index, (x, y) in enumerate(positions):
        cyl(root, 'Flower_Stem_%d' % index, (x, y, 0.5), (0.09, 0.09, 0.75), 'green')
        sphere(root, 'Flower_Head_%d' % index, (x, y, 0.95),
               (0.34, 0.34, 0.26), 'flower' if index % 2 == 0 else 'lamp')


def truck(root):
    box(root, 'Truck_Chassis', (0, 0, 0.95), (2.0, 4.2, 0.75), 'blue', bevel=0.14)
    box(root, 'Truck_Cab', (0, -1.05, 1.75), (1.9, 1.7, 1.25), 'blue', bevel=0.14)
    box(root, 'Truck_Window', (0, -1.92, 1.85), (1.55, 0.08, 0.72), 'glass', bevel=0.03)
    box(root, 'Truck_Bed', (0, 1.0, 1.42), (2.05, 2.3, 0.42), 'deep_blue', bevel=0.1)
    for side in (-1, 1):
        box(root, 'Truck_BedSide_%s' % side, (side * 0.98, 1.0, 1.75),
            (0.12, 2.3, 0.72), 'deep_blue', bevel=0.04)
    wheel(root, 'Wheel_FL', -1.0, -1.35, 0.48, 0.48, 0.28)
    wheel(root, 'Wheel_FR', 1.0, -1.35, 0.48, 0.48, 0.28)
    wheel(root, 'Wheel_RL', -1.0, 1.25, 0.48, 0.48, 0.28)
    wheel(root, 'Wheel_RR', 1.0, 1.25, 0.48, 0.48, 0.28)


def hauler(root):
    box(root, 'Hauler_Cab', (0, -1.6, 1.9), (2.0, 1.8, 1.5), 'blue', bevel=0.14)
    box(root, 'Hauler_Window', (0, -2.53, 2.0), (1.6, 0.08, 0.8), 'glass', bevel=0.03)
    box(root, 'Hauler_Chassis', (0, 0, 1.0), (2.1, 5.4, 0.7), 'deep_blue', bevel=0.12)
    box(root, 'Hauler_Bed', (0, 0.7, 1.55), (2.2, 3.6, 0.5), 'cream', bevel=0.1)
    for side in (-1, 1):
        box(root, 'Hauler_Side_%s' % side, (side * 1.05, 0.7, 2.0),
            (0.12, 3.6, 1.2), 'cream', bevel=0.04)
    box(root, 'Hauler_Tail', (0, 2.5, 2.0), (2.2, 0.12, 1.2), 'cream', bevel=0.04)
    wheel(root, 'Wheel_FL', -1.05, -1.9, 0.5, 0.5, 0.3)
    wheel(root, 'Wheel_FR', 1.05, -1.9, 0.5, 0.5, 0.3)
    wheel(root, 'Wheel_RL', -1.05, 1.4, 0.5, 0.5, 0.3)
    wheel(root, 'Wheel_RR', 1.05, 1.4, 0.5, 0.5, 0.3)


def chopper(root):
    box(root, 'Chopper_Body', (0, 0, 1.35), (2.2, 3.6, 1.7), 'green', bevel=0.16)
    box(root, 'Chopper_Cabin', (-0.1, -1.0, 2.8), (1.7, 1.5, 1.5), 'glass', bevel=0.14)
    box(root, 'Chopper_CabinRoof', (-0.1, -1.0, 3.62), (1.95, 1.7, 0.16), 'green', bevel=0.05)
    box(root, 'Chopper_Header', (0, -2.75, 0.9), (4.8, 0.9, 0.45), 'lime', bevel=0.06)
    for index in range(-5, 6):
        box(root, 'Chopper_Tooth_%d' % index, (index * 0.44, -3.15, 0.95),
            (0.1, 0.7, 0.5), 'steel', bevel=0.02)
    cyl(root, 'Chopper_Reel', (0, -2.9, 1.55), (4.5, 0.26, 0.26),
        'steel', (0, math.pi / 2, 0), bake=True)
    cyl(root, 'Chopper_Spout', (0.8, 0.4, 3.5), (0.5, 0.5, 3.0),
        'steel', (0.34, 0.0, -0.34))
    box(root, 'Chopper_SpoutTip', (1.4, 0.9, 4.8), (0.8, 0.6, 0.3), 'steel', bevel=0.05)
    wheel(root, 'Wheel_FL', -1.1, -1.0, 0.48, 0.48, 0.3)
    wheel(root, 'Wheel_FR', 1.1, -1.0, 0.48, 0.48, 0.3)
    wheel(root, 'Wheel_RL', -1.25, 1.1, 0.85, 0.85, 0.42)
    wheel(root, 'Wheel_RR', 1.25, 1.1, 0.85, 0.85, 0.42)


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
