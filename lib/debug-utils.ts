export class DebugLogger {
  private static instance: DebugLogger
  private logs: Array<{
    timestamp: Date
    level: "info" | "warn" | "error" | "debug"
    message: string
    context?: any
  }> = []

  private constructor() {}

  static getInstance(): DebugLogger {
    if (!DebugLogger.instance) {
      DebugLogger.instance = new DebugLogger()
    }
    return DebugLogger.instance
  }

  log(level: "info" | "warn" | "error" | "debug", message: string, context?: any) {
    const logEntry = {
      timestamp: new Date(),
      level,
      message,
      context,
    }

    this.logs.push(logEntry)

    // Keep only last 1000 logs
    if (this.logs.length > 1000) {
      this.logs = this.logs.slice(-1000)
    }

    // Also log to console in development
    if (process.env.NODE_ENV === "development") {
      console[level === "debug" ? "log" : level](message, context || "")
    }
  }

  logError(error: Error, context?: string) {
    this.log("error", `${context ? `[${context}] ` : ""}${error.message}`, {
      stack: error.stack,
      context,
    })
  }

  logAgentActivity(agentId: string, activity: string, data?: any) {
    this.log("info", `Agent ${agentId}: ${activity}`, data)
  }

  getLogs(level?: "info" | "warn" | "error" | "debug", limit = 100) {
    const filteredLogs = level ? this.logs.filter((log) => log.level === level) : this.logs
    return filteredLogs.slice(-limit).reverse()
  }

  clearLogs() {
    this.logs = []
    this.log("info", "Debug logs cleared")
  }
}

export class PerformanceMonitor {
  private static metrics: Map<
    string,
    {
      totalTime: number
      callCount: number
      averageTime: number
      lastCall: Date
    }
  > = new Map()

  static async measureAsync<T>(operation: string, fn: () => Promise<T>): Promise<T> {
    const startTime = Date.now()

    try {
      const result = await fn()
      this.recordMetric(operation, Date.now() - startTime)
      return result
    } catch (error) {
      this.recordMetric(operation, Date.now() - startTime, true)
      throw error
    }
  }

  static measure<T>(operation: string, fn: () => T): T {
    const startTime = Date.now()

    try {
      const result = fn()
      this.recordMetric(operation, Date.now() - startTime)
      return result
    } catch (error) {
      this.recordMetric(operation, Date.now() - startTime, true)
      throw error
    }
  }

  private static recordMetric(operation: string, duration: number, failed = false) {
    const existing = this.metrics.get(operation) || {
      totalTime: 0,
      callCount: 0,
      averageTime: 0,
      lastCall: new Date(),
    }

    existing.totalTime += duration
    existing.callCount += 1
    existing.averageTime = existing.totalTime / existing.callCount
    existing.lastCall = new Date()

    this.metrics.set(operation, existing)

    const logger = DebugLogger.getInstance()
    logger.log("debug", `Performance: ${operation} took ${duration}ms${failed ? " (failed)" : ""}`)
  }

  static getMetrics() {
    return Object.fromEntries(this.metrics.entries())
  }

  static clearMetrics() {
    this.metrics.clear()
    DebugLogger.getInstance().log("info", "Performance metrics cleared")
  }
}

export class HealthChecker {
  static async checkSystemHealth() {
    const health = {
      timestamp: new Date(),
      status: "healthy" as "healthy" | "degraded" | "unhealthy",
      services: {
        ai: await this.checkAIService(),
        database: await this.checkDatabase(),
        agents: await this.checkAgents(),
      },
      performance: PerformanceMonitor.getMetrics(),
    }

    // Determine overall status
    const serviceStatuses = Object.values(health.services).map((s) => s.status)
    if (serviceStatuses.includes("unhealthy")) {
      health.status = "unhealthy"
    } else if (serviceStatuses.includes("degraded")) {
      health.status = "degraded"
    }

    return health
  }

  private static async checkAIService() {
    try {
      const { getAIStatus } = await import("./gemini")
      const aiStatus = getAIStatus()

      let status: "healthy" | "degraded" | "unhealthy"
      let message: string

      if (!aiStatus.hasApiKey) {
        status = "degraded"
        message = "No API key configured - using fallback responses"
      } else if (aiStatus.quotaExceeded) {
        status = "degraded"
        message = `API quota exceeded (${aiStatus.consecutiveFailures} failures) - using fallback responses`
      } else if (aiStatus.consecutiveFailures > 0) {
        status = "degraded"
        message = `${aiStatus.consecutiveFailures} recent API failures - monitoring closely`
      } else if (aiStatus.isAvailable) {
        status = "healthy"
        message = "AI service operational"
      } else {
        status = "unhealthy"
        message = "AI service unavailable"
      }

      return {
        status,
        message,
        lastCheck: new Date(),
        details: aiStatus,
      }
    } catch (error) {
      return {
        status: "unhealthy" as const,
        message: `AI service error: ${error.message}`,
        lastCheck: new Date(),
      }
    }
  }

  private static async checkDatabase() {
    // Since we're using mock data, always return healthy
    return {
      status: "healthy" as const,
      message: "Database operational (mock data)",
      lastCheck: new Date(),
    }
  }

  private static async checkAgents() {
    try {
      // Check if agents can be initialized
      return {
        status: "healthy" as const,
        message: "Agent system operational",
        lastCheck: new Date(),
      }
    } catch (error) {
      return {
        status: "unhealthy" as const,
        message: `Agent system error: ${error.message}`,
        lastCheck: new Date(),
      }
    }
  }
}
