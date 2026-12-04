/**
 * PlantUML's message for a refused source (T30, #351 finding 25), read
 * from what the jar writes to stderr with `-pipe`, without Java's own
 * notices; the closing `Error line N` line is optional (T30b, #351
 * finding 33).
 */

import { describe, expect, it } from 'vitest';

import { plantUmlMessageOf } from './plantumlJar.js';

describe('plantUmlMessageOf', () => {
  it("reads PlantUML's message and line, past Java's notices", () => {
    expect(
      plantUmlMessageOf(
        [
          'Picked up JAVA_TOOL_OPTIONS: -Dx=1',
          'Picked up _JAVA_OPTIONS: -Dy=2',
          'INFO: Created user preferences directory.',
          'ERROR',
          '1',
          'Syntax Error? (Assumed diagram type: sequence)',
          'Error line 2 in standard input',
          '',
        ].join('\r\n'),
      ),
    ).toBe('Syntax Error? (Assumed diagram type: sequence) (line 2)');
  });

  it('reads the message without a line number when the jar omits the closing line (1.2026.1, #351 finding 33)', () => {
    expect(
      plantUmlMessageOf(
        [
          'Picked up JAVA_TOOL_OPTIONS: -Dx=1',
          'ERROR',
          '1',
          'cannot include /etc/x',
          '',
        ].join('\n'),
      ),
    ).toBe('cannot include /etc/x');
    expect(
      plantUmlMessageOf('ERROR\r\n1\r\nSyntax Error?\r\nmore detail\r\n'),
    ).toBe('Syntax Error? more detail');
  });

  it('is null for any other stderr: a crash or a killed run is no refusal', () => {
    expect(
      plantUmlMessageOf(
        'Picked up JAVA_TOOL_OPTIONS: x\nException in thread main\n',
      ),
    ).toBeNull();
    expect(plantUmlMessageOf('')).toBeNull();
    // An ERROR report cut short before its message, with or without the
    // closing line.
    expect(plantUmlMessageOf('ERROR')).toBeNull();
    expect(plantUmlMessageOf('ERROR\n1\n')).toBeNull();
    // No line number after ERROR: not PlantUML's report.
    expect(
      plantUmlMessageOf('ERROR\ncannot include x\nsecond line\n'),
    ).toBeNull();
    // A Java failure during the report is a crash, whose text stays out of
    // the reply (found in T30b's review).
    for (const failure of [
      'Exception in thread "main" java.lang.OutOfMemoryError: Java heap space',
      'java.lang.IllegalStateException: /home/x',
      'at net.sourceforge.plantuml.Run.main(Run.java:1)',
      'Caused by: java.io.IOException',
      '# A fatal error has been detected by the Java Runtime Environment:',
    ])
      expect(
        plantUmlMessageOf(`ERROR\n2\ncannot include x\n${failure}\n`),
      ).toBeNull();
    expect(
      plantUmlMessageOf('ERROR\n1\nError line 2 in standard input'),
    ).toBeNull();
  });
});
