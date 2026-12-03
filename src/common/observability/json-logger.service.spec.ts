import { JsonLoggerService } from './json-logger.service';

describe('JsonLoggerService', () => {
  let logger: JsonLoggerService;
  let stdout: jest.SpyInstance;
  let stderr: jest.SpyInstance;

  beforeEach(() => {
    logger = new JsonLoggerService();
    stdout = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    stderr = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('writes a single JSON object per line to stdout', () => {
    logger.log('hello', 'Ctx');
    expect(stdout).toHaveBeenCalledTimes(1);
    const line = stdout.mock.calls[0][0] as string;
    expect(line.endsWith('\n')).toBe(true);
    const entry = JSON.parse(line);
    expect(entry).toMatchObject({ level: 'log', message: 'hello', context: 'Ctx' });
    expect(typeof entry.timestamp).toBe('string');
  });

  it('routes errors to stderr and includes the stack', () => {
    logger.error('boom', 'stack-trace', 'Ctx');
    expect(stderr).toHaveBeenCalledTimes(1);
    expect(stdout).not.toHaveBeenCalled();
    const entry = JSON.parse(stderr.mock.calls[0][0] as string);
    expect(entry).toMatchObject({ level: 'error', message: 'boom', stack: 'stack-trace' });
  });

  it('serialises objects and drops disabled levels', () => {
    logger.log({ a: 1 });
    const entry = JSON.parse(stdout.mock.calls[0][0] as string);
    expect(entry.message).toBe('{"a":1}');

    logger.setLogLevels(['error']);
    logger.log('should be dropped');
    expect(stdout).toHaveBeenCalledTimes(1);
  });

  it('extracts the message from an Error instance', () => {
    logger.warn(new Error('warned'));
    const entry = JSON.parse(stdout.mock.calls[0][0] as string);
    expect(entry.message).toBe('warned');
  });
});
