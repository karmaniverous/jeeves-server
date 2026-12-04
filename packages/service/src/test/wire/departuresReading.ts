/**
 * Approved wire departures for writing only what was read (T16a, Decision 78): every `fileContent` reply that carries `content` gains `sha256`, and every `fileWrite` reply gains the `sha256` of the bytes written (and, from T30, answers the browse path: Decision 89). Each record is the baseline's with that one field added (checked when pinned). Pure data.
 *
 * @packageDocumentation
 */

import {
  D78_SHA256,
  D89_FILE_WRITE_PATH,
  type WireDeparture,
} from './departuresCommon.js';

/** Departures of the scenarios whose replies gain `sha256`. */
export const DEPARTURES_READING: Readonly<Record<string, WireDeparture>> = {
  'fileContent markdown': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      '3f948aa7eabd9e4fcb93563ccaa4b67fa91b126d65c335f0d11c9dc6ee26849b',
  },
  'fileContent markdown raw': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      'a622134e208d638b16273dc4f8bf7c3ffbf4f1807eff6b4e55e7de4351bf6c2a',
  },
  'fileContent dot-markdown': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      'de9278848843e8e5fae4e4545e2845ac39d60abae1bb18e6e811a9fc7a7c34e6',
  },
  'fileContent json': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      'de1422995b998169aa987736c2e16a6c5029e57b812946b4aab043f940e7dc43',
  },
  'fileContent csv': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      '08e848133b20c085aab47401b02a56ac3c99c763e7568e0dd464eb3840e78f52',
  },
  'fileContent csv raw': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      'b41ed1c4b720457f3ea15cfe0cf03b6fdcb85d6dd4d603682927333ea8fd7ab7',
  },
  'fileContent pdf': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      'f8e9240c9efbb84d69ef0ae0a7ca9bf9d2b338be9653b98e2a38f80243e059e8',
  },
  'fileContent mermaid raw': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      'f4f526e629b42a04f469a78e51946d18672cd6e6f7671b814dfbfbb7769cd9f3',
  },
  'fileContent plantuml unrenderable': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      '3b8573930a2bc87170912cd073d3e09e81d8053f605b6bd55aeb3cf468b7f783',
  },
  'fileContent large text': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      '0ed16310e8502f4d5a1c2488e110e27fec250c4f48c370f4a9dbb828da03ed19',
  },
  'fileContent percent name': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      '22ecf2ea0f86bbd82e92f17e04f601563938d4ed3e1ba7cd7a32c6281175a083',
  },
  'fileContent machine key': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      '3f948aa7eabd9e4fcb93563ccaa4b67fa91b126d65c335f0d11c9dc6ee26849b',
  },
  'fileContent path share': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      '9d42b7471efe547120c213f787cc96b8affe6a09a8642e66670f8ccbd31f52b5',
  },
  'fileContent expiring share': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      '9d42b7471efe547120c213f787cc96b8affe6a09a8642e66670f8ccbd31f52b5',
  },
  'fileContent deep share': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      '65106960f0f7f115d921940c86afa02ec5dc6da6eca13c7f68d331162fe06dc2',
  },
  'fileContent path share legacy key param': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      '9d42b7471efe547120c213f787cc96b8affe6a09a8642e66670f8ccbd31f52b5',
  },
  'fileContent percent name path share': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      '009755315c7532e4ac1e6b20785f8b4a2f004f9eeba21eaf4879d065287cbdad',
  },
  'fileContent shared scoped session': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      'ddd808bd5f8ce5bcfdee9bff65d2c3af24e682520683fc459dbc5564a63e735b',
  },
  'fileContent shared scoped machine key': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      'ddd808bd5f8ce5bcfdee9bff65d2c3af24e682520683fc459dbc5564a63e735b',
  },
  'fileContent shared share by scoped insider': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      'a6d34c62cf6bb9fe54fbcdfc537e910b9cdbced73c7b155e298e08e98ba079fd',
  },
  'fileContent private share': {
    before:
      "the reply had no sha256; now it carries sha256, the hex SHA-256 of the file's bytes on disk",
    allowedBy: D78_SHA256,
    status: 200,
    recordSha256:
      '50218983a18f06270081afe34cc6a9ca7703943aad33b93511f70a9a20c3e237',
  },
  fileWrite: {
    before:
      'the reply was { ok, path, size }, path the file system path; now path is the browse path (Decision 89) and it also carries sha256, the hash of the bytes written (Decision 78)',
    allowedBy: `${D78_SHA256}; ${D89_FILE_WRITE_PATH}`,
    status: 200,
    recordSha256:
      '5619a02b391bbc3b80104fc6bfa563087abf0ebc58233f20ee446ac5398ab3e8',
  },
  'fileWrite percent name': {
    before:
      'the reply was { ok, path, size }, path the file system path; now path is the browse path (Decision 89) and it also carries sha256, the hash of the bytes written (Decision 78)',
    allowedBy: `${D78_SHA256}; ${D89_FILE_WRITE_PATH}`,
    status: 200,
    recordSha256:
      '5f8df8343b2c6633cd1c173aeb486451752b13827176e5ea490ce198203da120',
  },
  'fileWrite machine key': {
    before:
      'the reply was { ok, path, size }, path the file system path; now path is the browse path (Decision 89) and it also carries sha256, the hash of the bytes written (Decision 78)',
    allowedBy: `${D78_SHA256}; ${D89_FILE_WRITE_PATH}`,
    status: 200,
    recordSha256:
      '716786d07ca7499cd806bf74020b8bb1a321ca22f76a018162dc076303251267',
  },
  'fileWrite scoped session in scope': {
    before:
      'the reply was { ok, path, size }, path the file system path; now path is the browse path (Decision 89) and it also carries sha256, the hash of the bytes written (Decision 78)',
    allowedBy: `${D78_SHA256}; ${D89_FILE_WRITE_PATH}`,
    status: 200,
    recordSha256:
      'c486f4f82c9a393386afc0f0af0ac52faf713b815e621fcaebb1a6359204efe6',
  },
};
