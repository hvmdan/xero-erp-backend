import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { MetricsController } from './metrics.controller';
import { MetricsService } from './metrics.service';

function buildController(config: Record<string, unknown>) {
  const controller = new MetricsController(new MetricsService(), {
    get: (key: string) => config[key],
  } as never);
  const res = { type: jest.fn(), send: jest.fn() } as unknown as {
    type: jest.Mock;
    send: jest.Mock;
  };
  (res.type as jest.Mock).mockReturnValue(res);
  return { controller, res };
}

describe('MetricsController lockdown', () => {
  it('returns 404 when metrics are disabled', async () => {
    const { controller, res } = buildController({ 'app.metricsEnabled': false });
    await expect(controller.scrape(undefined, res as never)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('stays open when no token is configured', async () => {
    const { controller, res } = buildController({ 'app.metricsEnabled': true });
    await controller.scrape(undefined, res as never);
    expect(res.send).toHaveBeenCalledTimes(1);
  });

  it('rejects a missing or wrong bearer token when one is configured', async () => {
    const { controller, res } = buildController({
      'app.metricsEnabled': true,
      'app.metricsAuthToken': 's3cr3t-metrics-token',
    });
    await expect(controller.scrape(undefined, res as never)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(controller.scrape('Bearer wrong-token', res as never)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(res.send).not.toHaveBeenCalled();
  });

  it('accepts the configured bearer token', async () => {
    const { controller, res } = buildController({
      'app.metricsEnabled': true,
      'app.metricsAuthToken': 's3cr3t-metrics-token',
    });
    await controller.scrape('Bearer s3cr3t-metrics-token', res as never);
    expect(res.send).toHaveBeenCalledTimes(1);
  });
});
