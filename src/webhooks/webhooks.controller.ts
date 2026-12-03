import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '@/common/decorators/access.decorator';
import { CurrentUser, TenantId } from '@/common/decorators/current-user.decorator';
import { WebhooksService } from './webhooks.service';
import { WEBHOOK_EVENTS } from './webhooks.events';
import {
  CreateWebhookEndpointDto,
  SendTestWebhookDto,
  UpdateWebhookEndpointDto,
  WebhookDeliveryQueryDto,
  WebhookEndpointQueryDto,
} from './dto/webhooks.dto';

@ApiTags('Webhooks')
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  @Get('events')
  @Permissions('webhooks:read')
  @ApiOperation({ summary: 'List the webhook event catalogue' })
  events() {
    return WEBHOOK_EVENTS;
  }

  @Get('deliveries')
  @Permissions('webhooks:read')
  @ApiOperation({ summary: 'List recent webhook deliveries' })
  deliveries(@TenantId() tenantId: string, @Query() query: WebhookDeliveryQueryDto) {
    return this.webhooks.listDeliveries(tenantId, query);
  }

  @Get()
  @Permissions('webhooks:read')
  @ApiOperation({ summary: 'List webhook endpoints' })
  findAll(@TenantId() tenantId: string, @Query() query: WebhookEndpointQueryDto) {
    return this.webhooks.findAllEndpoints(tenantId, query);
  }

  @Post()
  @Permissions('webhooks:write')
  @ApiOperation({ summary: 'Create a webhook endpoint (the signing secret is shown only once)' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateWebhookEndpointDto,
  ) {
    return this.webhooks.createEndpoint(tenantId, userId, dto);
  }

  @Patch(':id')
  @Permissions('webhooks:write')
  @ApiOperation({ summary: 'Update a webhook endpoint' })
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateWebhookEndpointDto,
  ) {
    return this.webhooks.updateEndpoint(tenantId, id, dto);
  }

  @Post(':id/rotate')
  @Permissions('webhooks:write')
  @ApiOperation({ summary: 'Rotate the signing secret of an endpoint' })
  rotate(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.webhooks.rotateSecret(tenantId, id);
  }

  @Post(':id/test')
  @Permissions('webhooks:write')
  @ApiOperation({ summary: 'Send a test delivery to an endpoint' })
  test(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: SendTestWebhookDto,
  ) {
    return this.webhooks.sendTest(tenantId, id, dto.delayMs ?? 0);
  }

  @Delete(':id')
  @Permissions('webhooks:delete')
  @ApiOperation({ summary: 'Delete a webhook endpoint' })
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.webhooks.removeEndpoint(tenantId, id);
  }
}
