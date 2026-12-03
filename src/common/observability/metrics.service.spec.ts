import { MetricsService } from './metrics.service';

describe('MetricsService', () => {
  let metrics: MetricsService;

  beforeEach(() => {
    metrics = new MetricsService();
  });

  it('renders counters with HELP/TYPE metadata and accumulates values', () => {
    metrics.incCounter('my_counter', 'A counter.', { a: 'b' });
    metrics.incCounter('my_counter', 'A counter.', { a: 'b' }, 2);
    const output = metrics.render();
    expect(output).toContain('# HELP my_counter A counter.');
    expect(output).toContain('# TYPE my_counter counter');
    expect(output).toContain('my_counter{a="b"} 3');
  });

  it('renders gauges', () => {
    metrics.setGauge('my_gauge', 'A gauge.', 42);
    expect(metrics.render()).toContain('my_gauge 42');
  });

  it('renders histogram buckets, sum and count cumulatively', () => {
    metrics.observeHistogram('my_hist', 'A histogram.', 0.3, {}, [0.1, 0.5, 1]);
    metrics.observeHistogram('my_hist', 'A histogram.', 0.05, {}, [0.1, 0.5, 1]);
    const output = metrics.render();
    expect(output).toContain('# TYPE my_hist histogram');
    expect(output).toContain('my_hist_bucket{le="0.1"} 1');
    expect(output).toContain('my_hist_bucket{le="0.5"} 2');
    expect(output).toContain('my_hist_bucket{le="+Inf"} 2');
    expect(output).toContain('my_hist_sum 0.35');
    expect(output).toContain('my_hist_count 2');
  });

  it('records HTTP requests as a counter and a histogram', () => {
    metrics.recordHttpRequest('GET', '/api/v1/health', 200, 0.01);
    const output = metrics.render();
    expect(output).toContain(
      'http_requests_total{method="GET",route="/api/v1/health",status="200"} 1',
    );
    expect(output).toContain(
      'http_request_duration_seconds_count{method="GET",route="/api/v1/health"} 1',
    );
  });

  it('escapes label values', () => {
    metrics.incCounter('esc', 'Escaped.', { path: 'a"b\\c' });
    expect(metrics.render()).toContain(String.raw`esc{path="a\"b\\c"} 1`);
  });

  it('always exposes process metrics', () => {
    const output = metrics.render();
    expect(output).toContain('process_uptime_seconds');
    expect(output).toContain('process_resident_memory_bytes');
  });
});
