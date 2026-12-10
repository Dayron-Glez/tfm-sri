// Perfil del edificio (PLAN.md §8.2): todo lo específico de un edificio está
// en `config/edificios/*.yaml`; el código no sabe nada de ninguno.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { ServiceIdSchema } from './catalog.ts';
import { CONFIG_DIR, readConfigFile } from './load.ts';
import type { Maps } from './maps.ts';
import { InstallationTypeSchema, OriginSchema, WHOLE_BUILDING, isHvac } from './model.ts';

const IdSchema = z.string().regex(/^[a-z0-9][a-z0-9_-]*$/, 'Solo minúsculas, dígitos, «_» y «-»');

export const ZONE_KINDS = ['interior', 'exterior'] as const;

/** El simulador elige con él el patrón de ocupación (D-41). */
export const ZONE_USES = ['living', 'kitchen', 'bedroom', 'bathroom', 'office', 'other'] as const;
export type ZoneUse = (typeof ZONE_USES)[number];

const ZoneSchema = z
  .object({
    id: IdSchema,
    kind: z.enum(ZONE_KINDS),
    floor: z.number().int().optional(),
    use: z.enum(ZONE_USES).optional(),
  })
  .strict();
export type Zone = z.infer<typeof ZoneSchema>;

export const CONNECTOR_TYPES = ['mqtt-z2m', 'modbus-tcp', 'http-poll', 'file-import', 'bacnet'] as const;
export type ConnectorType = (typeof CONNECTOR_TYPES)[number];

const DurationSchema = z.string().regex(/^\d+(s|m|h)$/, 'Duración como «30s», «15m» o «1h»');

const Z2mSourceSchema = z
  .object({
    devices: z
      .array(
        z
          .object({
            id: z.string().min(1), // friendly_name en Zigbee2MQTT
            model: z.string().min(1),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();

const ModbusSourceSchema = z
  .object({
    host: z.string().min(1),
    port: z.number().int().min(1).max(65535),
    unitId: z.number().int().min(0).max(255),
    map: z.string().min(1),
    every: DurationSchema.default('30s'),
  })
  .strict();

const HttpPollSourceSchema = z
  .object({
    provider: z.string().min(1),
    every: DurationSchema,
    vars: z.array(z.string().min(1)).min(1),
  })
  .strict();

const FileImportSourceSchema = z
  .object({
    format: z.string().min(1),
    path: z.string().min(1),
  })
  .strict();

const InstallationBase = {
  id: IdSchema,
  /**
   * Nombre legible en castellano («Calefactor del baño»), cuando el del tipo
   * no basta para reconocerla. La web lo usa en lugar del tipo (D-108).
   */
  name: z.string().trim().min(1).optional(),
  type: InstallationTypeSchema,
  zone: z.string().min(1),
  serves: z.array(IdSchema).min(1).optional(),
  origin: OriginSchema.default('measured'),
  /** En W. */
  ratedPower: z.number().positive().optional(),
};

/**
 * Una segunda fuente de las mismas series: exportaciones que se importan a
 * posteriori para rellenar los huecos de la fuente en directo (D-97).
 */
const FileBackupSchema = z.object({ map: z.string().min(1) }).strict();

const ConnectedBase = { ...InstallationBase, fileBackup: FileBackupSchema.optional() };

const ConnectedInstallationSchema = z.discriminatedUnion('connector', [
  z.object({ ...ConnectedBase, connector: z.literal('mqtt-z2m'), source: Z2mSourceSchema }).strict(),
  z.object({ ...ConnectedBase, connector: z.literal('modbus-tcp'), source: ModbusSourceSchema }).strict(),
  z.object({ ...ConnectedBase, connector: z.literal('http-poll'), source: HttpPollSourceSchema }).strict(),
  z.object({ ...ConnectedBase, connector: z.literal('file-import'), source: FileImportSourceSchema }).strict(),
  z.object({ ...ConnectedBase, connector: z.literal('bacnet'), source: z.record(z.string(), z.unknown()) }).strict(),
]);

/** Sin datos: declarativa (D-24) o solo topología, como un equipo virtual (D-28). */
const UnconnectedInstallationSchema = z
  .object({ ...InstallationBase, declarative: z.boolean().default(false) })
  .strict();

const InstallationSchema = z.union([ConnectedInstallationSchema, UnconnectedInstallationSchema]);
export type Installation = z.infer<typeof InstallationSchema>;
export type ConnectedInstallation = z.infer<typeof ConnectedInstallationSchema>;
export type ModbusInstallation = Extract<ConnectedInstallation, { connector: 'modbus-tcp' }>;

export function isConnected(installation: Installation): installation is ConnectedInstallation {
  return 'connector' in installation;
}

const ProfileObjectSchema = z
  .object({
    building: IdSchema,
    /** Nombre legible para la web; sin él se muestra el id (D-108). */
    name: z.string().trim().min(1).optional(),
    timezone: z.string().min(1),
    location: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).strict(),
    zones: z.array(ZoneSchema).min(1),
    installations: z.array(InstallationSchema).min(1),
    /** id de servicio → nivel declarado en el cuestionario */
    declarative: z.record(z.string(), z.number().int().min(0)).default({}),
    /**
     * id de servicio → si está presente, cuando el tipo de instalación no lo
     * dice bien (`presence_note` del catálogo). Manda sobre `present_with` (D-73).
     */
    presence: z.record(ServiceIdSchema, z.boolean()).default({}),
  })
  .strict();
export type Profile = z.infer<typeof ProfileObjectSchema>;

export const ProfileSchema = ProfileObjectSchema.superRefine((profile, ctx) => {
  for (const issue of checkProfileReferences(profile)) {
    ctx.addIssue({ code: 'custom', message: issue.message, path: issue.path });
  }
});

interface ProfileIssue {
  message: string;
  path: (string | number)[];
}

export function checkProfileReferences(profile: Profile): ProfileIssue[] {
  const issues: ProfileIssue[] = [];
  const zonesById = new Map(profile.zones.map((zone) => [zone.id, zone]));

  for (const id of duplicates(profile.zones.map((zone) => zone.id))) {
    issues.push({ message: `Zona repetida: ${id}`, path: ['zones'] });
  }
  for (const id of duplicates(profile.installations.map((installation) => installation.id))) {
    issues.push({ message: `Instalación repetida: ${id}`, path: ['installations'] });
  }

  const z2mDeviceIds: string[] = [];
  profile.installations.forEach((installation, index) => {
    const path = ['installations', index];
    if (installation.zone !== WHOLE_BUILDING && !zonesById.has(installation.zone)) {
      issues.push({ message: `${installation.id}: la zona «${installation.zone}» no existe`, path: [...path, 'zone'] });
    }
    if (isHvac(installation.type) && !installation.serves) {
      issues.push({ message: `${installation.id}: un equipo de climatización debe declarar «serves» (D-02)`, path });
    }
    if (!isHvac(installation.type) && installation.serves) {
      issues.push({
        message: `${installation.id}: «serves» solo tiene sentido en equipos de climatización`,
        path: [...path, 'serves'],
      });
    }
    for (const servedZoneId of installation.serves ?? []) {
      const servedZone = zonesById.get(servedZoneId);
      if (!servedZone) {
        issues.push({
          message: `${installation.id}: sirve a «${servedZoneId}», que no existe`,
          path: [...path, 'serves'],
        });
      } else if (servedZone.kind !== 'interior') {
        issues.push({
          message: `${installation.id}: sirve a «${servedZoneId}», que no es interior`,
          path: [...path, 'serves'],
        });
      }
    }
    if (isConnected(installation) && installation.connector === 'mqtt-z2m') {
      z2mDeviceIds.push(...installation.source.devices.map((device) => device.id));
    }
  });
  for (const id of duplicates(z2mDeviceIds)) {
    issues.push({ message: `Dispositivo Zigbee2MQTT en más de una instalación: ${id}`, path: ['installations'] });
  }
  return issues;
}

function duplicates(values: string[]): string[] {
  return [...new Set(values.filter((value, index) => values.indexOf(value) !== index))];
}

export function checkProfileMaps(profile: Profile, maps: Maps): string[] {
  const problems: string[] = [];
  for (const installation of profile.installations.filter(isConnected)) {
    if (installation.connector === 'mqtt-z2m') {
      for (const device of installation.source.devices) {
        if (!maps.z2mByModel.has(device.model)) {
          problems.push(`${installation.id}/${device.id}: no hay mapa para el modelo «${device.model}»`);
        }
      }
    }
    if (installation.connector === 'modbus-tcp' && !maps.modbusById.has(installation.source.map)) {
      problems.push(`${installation.id}: no hay mapa Modbus «${installation.source.map}»`);
    }
    if (installation.fileBackup && !maps.fileById.has(installation.fileBackup.map)) {
      problems.push(`${installation.id}: no hay mapa de ficheros «${installation.fileBackup.map}»`);
    }
    if (installation.connector === 'http-poll') {
      const map = maps.httpById.get(installation.source.provider);
      if (!map) {
        problems.push(`${installation.id}: no hay mapa HTTP «${installation.source.provider}»`);
      } else {
        for (const variable of installation.source.vars) {
          if (!map.fields.some((field) => field.var === variable)) {
            problems.push(`${installation.id}: el mapa «${map.id}» no tiene la variable «${variable}»`);
          }
        }
      }
    }
  }
  return problems;
}

const PROFILES_DIR = join(CONFIG_DIR, 'edificios');

/** Por id (`config/edificios/<id>.yaml`) o por ruta. */
export function loadProfile(idOrPath: string): Profile {
  const path = /[\\/]|\.ya?ml$/i.test(idOrPath) ? idOrPath : join(PROFILES_DIR, `${idOrPath}.yaml`);
  return readConfigFile(path, ProfileSchema);
}

/**
 * Los ids que acepta `loadProfile`: los `<id>.yaml` de `config/edificios/`, en
 * orden. Solo `.yaml`, porque `loadProfile` busca por id con esa extensión.
 */
export function listProfileIds(directory: string = PROFILES_DIR): string[] {
  return readdirSync(directory)
    .filter((name) => name.endsWith('.yaml'))
    .map((name) => name.slice(0, -'.yaml'.length))
    .sort();
}

const MILLISECONDS_PER_UNIT = { s: 1_000, m: 60_000, h: 3_600_000 } as const;

export function durationToMilliseconds(duration: string): number {
  const match = /^(\d+)(s|m|h)$/.exec(duration);
  if (!match) throw new Error(`Duración no válida: ${duration}`);
  return Number(match[1]) * MILLISECONDS_PER_UNIT[match[2] as keyof typeof MILLISECONDS_PER_UNIT];
}
