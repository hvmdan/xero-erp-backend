import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '@/common/decorators/access.decorator';
import { CurrentUser, TenantId } from '@/common/decorators/current-user.decorator';
import { AiService } from './ai.service';
import { ForecastService } from './forecast.service';
import { ChatDto, ConversationQueryDto, DemandForecastQueryDto, InventoryForecastQueryDto } from './dto/ai.dto';

@ApiTags('AI Copilot')
@Controller('ai')
export class AiController {
  constructor(
    private readonly aiService: AiService,
    private readonly forecastService: ForecastService,
  ) {}

  @Post('chat')
  @Permissions('ai:write')
  @ApiOperation({ summary: 'Ask the AI copilot a question grounded in live ERP metrics' })
  chat(@TenantId() tenantId: string, @CurrentUser('id') userId: string, @Body() dto: ChatDto) {
    return this.aiService.chat(tenantId, userId, dto);
  }

  @Get('insights')
  @Permissions('ai:read')
  @ApiOperation({ summary: 'Business snapshot KPIs and auto-generated insights' })
  insights(@TenantId() tenantId: string) {
    return this.aiService.insights(tenantId);
  }

  @Get('conversations')
  @Permissions('ai:read')
  @ApiOperation({ summary: 'List the current user’s copilot conversations' })
  listConversations(
    @TenantId() tenantId: string,
    @CurrentUser('id') userId: string,
    @Query() query: ConversationQueryDto,
  ) {
    return this.aiService.listConversations(tenantId, userId, query);
  }

  @Get('conversations/:id')
  @Permissions('ai:read')
  @ApiOperation({ summary: 'Get a conversation with its messages' })
  getConversation(
    @TenantId() tenantId: string,
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ) {
    return this.aiService.getConversation(tenantId, userId, id);
  }

  @Delete('conversations/:id')
  @Permissions('ai:write')
  @ApiOperation({ summary: 'Delete a copilot conversation' })
  deleteConversation(
    @TenantId() tenantId: string,
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ) {
    return this.aiService.deleteConversation(tenantId, userId, id);
  }

  @Get('forecast/demand')
  @Permissions('ai:read')
  @ApiOperation({ summary: 'Forecast product demand using trend and seasonality' })
  forecastDemand(@TenantId() tenantId: string, @Query() query: DemandForecastQueryDto) {
    return this.forecastService.demand(tenantId, query);
  }

  @Get('forecast/inventory')
  @Permissions('ai:read')
  @ApiOperation({ summary: 'Recommend reorder quantities based on sales velocity' })
  forecastInventory(@TenantId() tenantId: string, @Query() query: InventoryForecastQueryDto) {
    return this.forecastService.inventory(tenantId, query);
  }
}
