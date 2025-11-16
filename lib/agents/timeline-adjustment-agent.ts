import { BaseAgent, type AgentMessage } from "./base-agent"

export interface TimelineAdjustment {
  id: string
  taskId: string
  taskTitle: string
  originalStartDate: Date
  originalEndDate: Date
  adjustedStartDate: Date
  adjustedEndDate: Date
  reason: string
  impact: "low" | "medium" | "high" | "critical"
  confidence: number
  dependencies: string[]
}

export interface GanttOptimization {
  adjustments: TimelineAdjustment[]
  newProjectEndDate: Date
  timelineSavings: number // in days
  resourceOptimizations: Array<{
    resourceId: string
    originalUtilization: number
    optimizedUtilization: number
    tasks: string[]
  }>
  parallelizationOpportunities: Array<{
    taskGroup: string[]
    potentialTimeSaving: number
    requirements: string[]
  }>
  recommendations: string[]
}

export class TimelineAdjustmentAgent extends BaseAgent {
  private currentTimeline: Map<string, any> = new Map()
  private optimizationHistory: GanttOptimization[] = []
  private resourceCapacity: Map<string, number> = new Map()

  constructor() {
    super("timeline-adjuster", "Timeline Adjustment Agent")
  }

  async process(data: {
    project: any
    tasks: any[]
    dependencies: any[]
    resources: any[]
    constraints: any[]
  }): Promise<GanttOptimization> {
    this.updateState({ status: "processing", currentTask: "Analyzing timeline optimization" })

    try {
      // Update internal state
      data.tasks.forEach((task) => this.currentTimeline.set(task.id, task))
      data.resources.forEach((resource) => this.resourceCapacity.set(resource.id, resource.capacity || 40))

      // Analyze current timeline efficiency using rule-based system
      const timelineAnalysis = this.analyzeTimelineEfficiencyFallback(data)

      // Generate timeline adjustments
      const adjustments = this.generateTimelineAdjustments(data)

      // Identify parallelization opportunities
      const parallelizationOps = this.identifyParallelizationOpportunities(data)

      // Optimize resource allocation
      const resourceOptimizations = this.optimizeResourceAllocation(data)

      // Calculate new project end date
      const newEndDate = this.calculateNewProjectEndDate(adjustments, data.tasks)

      // Generate comprehensive recommendations
      const recommendations = this.generateTimelineRecommendationsFallback(data, adjustments)

      const optimization: GanttOptimization = {
        adjustments,
        newProjectEndDate: newEndDate,
        timelineSavings: this.calculateTimelineSavings(data.project?.endDate, newEndDate),
        resourceOptimizations,
        parallelizationOpportunities: parallelizationOps,
        recommendations,
      }

      // Store optimization history
      this.optimizationHistory.push(optimization)

      // Communicate timeline changes to other agents
      await this.communicateTimelineChanges(adjustments)

      this.updateState({
        status: "active",
        confidence: 85,
        currentTask: "Monitoring timeline optimization",
      })

      return optimization
    } catch (error) {
      console.error("Error in timeline adjustment process:", error)
      this.updateState({ status: "error", currentTask: "Timeline adjustment failed" })

      // Return fallback optimization
      return this.getFallbackOptimization(data)
    }
  }

  private analyzeTimelineEfficiencyFallback(data: any) {
    const tasks = data.tasks || []
    const dependencies = data.dependencies || []

    // Calculate efficiency based on task utilization and buffer time
    let totalDuration = 0
    let actualWorkTime = 0

    for (const task of tasks) {
      const duration = Math.floor(
        (new Date(task.endDate).getTime() - new Date(task.startDate).getTime()) / (1000 * 60 * 60 * 24),
      )
      const estimatedWork = (task.estimatedHours || 0) / 8 // Convert to days

      totalDuration += duration
      actualWorkTime += estimatedWork
    }

    const efficiency = totalDuration > 0 ? Math.round((actualWorkTime / totalDuration) * 100) : 100
    const bottlenecks = this.identifyBottlenecks(tasks, dependencies)

    return {
      efficiency,
      bottlenecks,
      insights: `Timeline efficiency: ${efficiency}%. ${bottlenecks.length} bottlenecks identified.`,
    }
  }

  private identifyBottlenecks(tasks: any[], dependencies: any[]): string[] {
    const bottlenecks: string[] = []

    // Find tasks with many dependencies
    const dependencyCount = new Map<string, number>()
    dependencies.forEach((dep) => {
      dependencyCount.set(dep.toTask, (dependencyCount.get(dep.toTask) || 0) + 1)
    })

    // Tasks with 3+ dependencies are potential bottlenecks
    for (const [taskId, count] of dependencyCount.entries()) {
      if (count >= 3) {
        const task = tasks.find((t) => t.id === taskId)
        if (task) {
          bottlenecks.push(`Task "${task.title}" has ${count} dependencies`)
        }
      }
    }

    return bottlenecks
  }

  private generateTimelineAdjustments(data: any): TimelineAdjustment[] {
    const adjustments: TimelineAdjustment[] = []
    const tasks = data.tasks || []
    const dependencies = data.dependencies || []

    // Analyze each task for optimization opportunities
    for (const task of tasks) {
      const taskDeps = dependencies.filter((dep: any) => dep.toTask === task.id)
      const dependentTasks = dependencies.filter((dep: any) => dep.fromTask === task.id)

      // Check if task can start earlier
      const earliestStart = this.calculateEarliestStartDate(task, taskDeps, tasks)
      const currentStart = new Date(task.startDate)

      if (earliestStart < currentStart) {
        const daysSaved = Math.floor((currentStart.getTime() - earliestStart.getTime()) / (1000 * 60 * 60 * 24))

        if (daysSaved > 0) {
          const adjustment: TimelineAdjustment = {
            id: `adj-${task.id}-${Date.now()}`,
            taskId: task.id,
            taskTitle: task.title,
            originalStartDate: currentStart,
            originalEndDate: new Date(task.endDate),
            adjustedStartDate: earliestStart,
            adjustedEndDate: new Date(
              earliestStart.getTime() + (new Date(task.endDate).getTime() - currentStart.getTime()),
            ),
            reason: `Can start ${daysSaved} days earlier based on dependency analysis`,
            impact: daysSaved > 5 ? "high" : daysSaved > 2 ? "medium" : "low",
            confidence: 85,
            dependencies: taskDeps.map((dep: any) => dep.fromTask),
          }

          adjustments.push(adjustment)
        }
      }

      // Check for duration optimization based on historical data
      if (task.estimatedHours && task.actualHours && task.actualHours > 0) {
        const efficiency = task.estimatedHours / task.actualHours
        if (efficiency > 1.2) {
          // Task is taking 20% longer than estimated
          const currentDuration = Math.floor(
            (new Date(task.endDate).getTime() - new Date(task.startDate).getTime()) / (1000 * 60 * 60 * 24),
          )
          const optimizedDuration = Math.ceil(currentDuration / efficiency)

          if (optimizedDuration < currentDuration) {
            const adjustment: TimelineAdjustment = {
              id: `dur-${task.id}-${Date.now()}`,
              taskId: task.id,
              taskTitle: task.title,
              originalStartDate: new Date(task.startDate),
              originalEndDate: new Date(task.endDate),
              adjustedStartDate: new Date(task.startDate),
              adjustedEndDate: new Date(new Date(task.startDate).getTime() + optimizedDuration * 24 * 60 * 60 * 1000),
              reason: `Duration can be optimized based on efficiency analysis`,
              impact: "medium",
              confidence: 75,
              dependencies: dependentTasks.map((dep: any) => dep.toTask),
            }

            adjustments.push(adjustment)
          }
        }
      }
    }

    return adjustments.slice(0, 10) // Limit to top 10 adjustments
  }

  private calculateEarliestStartDate(task: any, dependencies: any[], allTasks: any[]): Date {
    if (dependencies.length === 0) {
      return new Date(task.startDate)
    }

    let latestDependencyEnd = new Date(0)

    for (const dep of dependencies) {
      const depTask = allTasks.find((t) => t.id === dep.fromTask)
      if (depTask) {
        const depEndDate = new Date(depTask.endDate)
        if (depEndDate > latestDependencyEnd) {
          latestDependencyEnd = depEndDate
        }
      }
    }

    // Add 1 day buffer after dependency completion
    return new Date(latestDependencyEnd.getTime() + 24 * 60 * 60 * 1000)
  }

  private identifyParallelizationOpportunities(data: any) {
    const opportunities = []
    const tasks = data.tasks || []
    const dependencies = data.dependencies || []

    // Group tasks by their dependency level
    const dependencyLevels = new Map<number, string[]>()

    for (const task of tasks) {
      const level = this.calculateDependencyLevel(task.id, dependencies)
      if (!dependencyLevels.has(level)) {
        dependencyLevels.set(level, [])
      }
      dependencyLevels.get(level)!.push(task.id)
    }

    // Find tasks at the same level that can be parallelized
    for (const [level, taskIds] of dependencyLevels.entries()) {
      if (taskIds.length > 1) {
        const tasksAtLevel = tasks.filter((t: any) => taskIds.includes(t.id))
        const totalDuration = tasksAtLevel.reduce((sum: number, t: any) => {
          return (
            sum + Math.floor((new Date(t.endDate).getTime() - new Date(t.startDate).getTime()) / (1000 * 60 * 60 * 24))
          )
        }, 0)

        const maxDuration = Math.max(
          ...tasksAtLevel.map((t: any) =>
            Math.floor((new Date(t.endDate).getTime() - new Date(t.startDate).getTime()) / (1000 * 60 * 60 * 24)),
          ),
        )

        const potentialSaving = totalDuration - maxDuration

        if (potentialSaving > 3) {
          // At least 3 days saving
          opportunities.push({
            taskGroup: taskIds,
            potentialTimeSaving: potentialSaving,
            requirements: [
              "Ensure sufficient resources for parallel execution",
              "Verify no hidden dependencies exist",
              "Coordinate team communication",
            ],
          })
        }
      }
    }

    return opportunities.slice(0, 5) // Top 5 opportunities
  }

  private calculateDependencyLevel(taskId: string, dependencies: any[]): number {
    const visited = new Set<string>()

    const dfs = (id: string): number => {
      if (visited.has(id)) return 0
      visited.add(id)

      const deps = dependencies.filter((dep) => dep.toTask === id)
      if (deps.length === 0) return 0

      return 1 + Math.max(...deps.map((dep) => dfs(dep.fromTask)))
    }

    return dfs(taskId)
  }

  private optimizeResourceAllocation(data: any) {
    const optimizations = []
    const resources = data.resources || []
    const tasks = data.tasks || []

    for (const resource of resources) {
      const assignedTasks = tasks.filter((t: any) => t.assigneeId === resource.id)
      const currentUtilization = this.calculateResourceUtilization(resource, assignedTasks)

      if (currentUtilization > 100) {
        // Resource is overallocated
        const optimization = {
          resourceId: resource.id,
          originalUtilization: currentUtilization,
          optimizedUtilization: 90, // Target 90% utilization
          tasks: assignedTasks.map((t: any) => t.id),
        }
        optimizations.push(optimization)
      } else if (currentUtilization < 60) {
        // Resource is underutilized
        const optimization = {
          resourceId: resource.id,
          originalUtilization: currentUtilization,
          optimizedUtilization: 80, // Target 80% utilization
          tasks: assignedTasks.map((t: any) => t.id),
        }
        optimizations.push(optimization)
      }
    }

    return optimizations
  }

  private calculateResourceUtilization(resource: any, tasks: any[]): number {
    const totalHours = tasks.reduce((sum, task) => sum + (task.estimatedHours || 0), 0)
    const capacity = resource.capacity || 40 // Default 40 hours per week
    const weeks = 4 // Assume 4-week period

    return Math.round((totalHours / (capacity * weeks)) * 100)
  }

  private calculateNewProjectEndDate(adjustments: TimelineAdjustment[], tasks: any[]): Date {
    // Find the latest task end date after adjustments
    let latestEndDate = new Date(0)

    for (const task of tasks) {
      const adjustment = adjustments.find((adj) => adj.taskId === task.id)
      const endDate = adjustment ? adjustment.adjustedEndDate : new Date(task.endDate)

      if (endDate > latestEndDate) {
        latestEndDate = endDate
      }
    }

    return latestEndDate
  }

  private calculateTimelineSavings(originalEndDate: string | undefined, newEndDate: Date): number {
    if (!originalEndDate) return 0

    const original = new Date(originalEndDate)
    const timeDiff = original.getTime() - newEndDate.getTime()
    return Math.floor(timeDiff / (1000 * 60 * 60 * 24))
  }

  private generateTimelineRecommendationsFallback(data: any, adjustments: TimelineAdjustment[]): string[] {
    const recommendations = []

    // Base recommendations
    recommendations.push("Review proposed timeline adjustments carefully")
    recommendations.push("Ensure resource availability for parallel tasks")
    recommendations.push("Monitor critical path changes closely")

    // Recommendations based on adjustments
    if (adjustments.length > 0) {
      const highImpactAdjustments = adjustments.filter((adj) => adj.impact === "high")
      if (highImpactAdjustments.length > 0) {
        recommendations.push("Prioritize high-impact timeline adjustments")
        recommendations.push("Communicate timeline changes to stakeholders")
      }

      const dependencyAdjustments = adjustments.filter((adj) => adj.dependencies.length > 0)
      if (dependencyAdjustments.length > 0) {
        recommendations.push("Verify dependency changes don't create conflicts")
      }
    }

    // Recommendations based on project data
    const tasks = data.tasks || []
    const overdueTasks = tasks.filter((task: any) => {
      const endDate = new Date(task.endDate)
      return endDate < new Date() && task.status !== "completed"
    })

    if (overdueTasks.length > 0) {
      recommendations.push("Address overdue tasks immediately")
      recommendations.push("Consider extending project timeline")
    }

    return recommendations.slice(0, 8) // Limit to 8 recommendations
  }

  private async communicateTimelineChanges(adjustments: TimelineAdjustment[]) {
    if (adjustments.length > 0) {
      await this.broadcast(
        "timeline_update",
        {
          adjustments,
          impactedTasks: adjustments.map((adj) => adj.taskId),
          timelineSavings: adjustments.reduce((sum, adj) => {
            const originalDuration = adj.originalEndDate.getTime() - adj.originalStartDate.getTime()
            const adjustedDuration = adj.adjustedEndDate.getTime() - adj.adjustedStartDate.getTime()
            return sum + Math.floor((originalDuration - adjustedDuration) / (1000 * 60 * 60 * 24))
          }, 0),
        },
        "medium",
      )
    }
  }

  private getFallbackOptimization(data: any): GanttOptimization {
    const tasks = data.tasks || []
    const project = data.project || {}

    return {
      adjustments: [],
      newProjectEndDate: new Date(project.endDate || Date.now() + 30 * 24 * 60 * 60 * 1000),
      timelineSavings: 0,
      resourceOptimizations: [],
      parallelizationOpportunities: [],
      recommendations: [
        "Timeline analysis temporarily unavailable",
        "Monitor project progress manually",
        "Review task dependencies regularly",
        "Ensure adequate resource allocation",
      ],
    }
  }

  async handleMessage(message: AgentMessage): Promise<void> {
    switch (message.type) {
      case "risk_alert":
        await this.handleRiskAlert(message.data)
        break
      case "resource_request":
        await this.handleResourceRequest(message.data)
        break
      case "dependency_change":
        await this.handleDependencyChange(message.data)
        break
      default:
        console.log(`Timeline adjuster received unhandled message type: ${message.type}`)
    }
  }

  private async handleRiskAlert(data: any) {
    // Adjust timeline based on risk alerts
    if (data.risk && data.risk.type === "timeline") {
      // Create timeline adjustment to mitigate timeline risk
      const affectedTasks = data.risk.affectedTasks || []

      for (const taskId of affectedTasks) {
        const task = this.currentTimeline.get(taskId)
        if (task) {
          // Extend deadline by 20% as buffer
          const currentDuration = new Date(task.endDate).getTime() - new Date(task.startDate).getTime()
          const bufferTime = currentDuration * 0.2

          const adjustment: TimelineAdjustment = {
            id: `risk-adj-${taskId}-${Date.now()}`,
            taskId,
            taskTitle: task.title,
            originalStartDate: new Date(task.startDate),
            originalEndDate: new Date(task.endDate),
            adjustedStartDate: new Date(task.startDate),
            adjustedEndDate: new Date(new Date(task.endDate).getTime() + bufferTime),
            reason: `Timeline extended due to risk alert: ${data.risk.description}`,
            impact: "high",
            confidence: 80,
            dependencies: [],
          }

          // Apply the adjustment
          this.currentTimeline.set(taskId, {
            ...task,
            endDate: adjustment.adjustedEndDate.toISOString(),
          })
        }
      }
    }
  }

  private async handleResourceRequest(data: any) {
    // Adjust timeline based on resource availability
    if (data.urgency === "high" && data.teamId) {
      // Extend timelines for affected team's tasks
      const teamTasks = Array.from(this.currentTimeline.values()).filter((task: any) => task.teamId === data.teamId)

      for (const task of teamTasks) {
        if (task.status !== "completed") {
          const extensionDays = 2 // Add 2 days buffer
          const newEndDate = new Date(new Date(task.endDate).getTime() + extensionDays * 24 * 60 * 60 * 1000)

          this.currentTimeline.set(task.id, {
            ...task,
            endDate: newEndDate.toISOString(),
          })
        }
      }
    }
  }

  private async handleDependencyChange(data: any) {
    // Recalculate timeline based on dependency changes
    if (data.affectedTasks) {
      for (const taskId of data.affectedTasks) {
        const task = this.currentTimeline.get(taskId)
        if (task && data.newStatus === "completed") {
          // Dependency completed - check if dependent tasks can start earlier
          const dependentTasks = Array.from(this.currentTimeline.values()).filter(
            (t: any) => t.dependencies && t.dependencies.includes(data.changedTask),
          )

          for (const depTask of dependentTasks) {
            if (depTask.status === "pending") {
              // Can potentially start earlier
              const earlierStart = new Date(
                Math.max(
                  new Date().getTime(),
                  new Date(depTask.startDate).getTime() - 24 * 60 * 60 * 1000, // 1 day earlier
                ),
              )

              this.currentTimeline.set(depTask.id, {
                ...depTask,
                startDate: earlierStart.toISOString(),
              })
            }
          }
        }
      }
    }
  }

  // Public methods
  getOptimizationHistory(): GanttOptimization[] {
    return [...this.optimizationHistory]
  }

  getCurrentTimeline(): any[] {
    return Array.from(this.currentTimeline.values())
  }

  getTimelineAdjustments(): TimelineAdjustment[] {
    return this.optimizationHistory.flatMap((opt) => opt.adjustments)
  }
}
