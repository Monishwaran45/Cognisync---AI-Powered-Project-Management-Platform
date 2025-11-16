import { BaseAgent, type AgentMessage } from "./base-agent"

export interface ResourceAllocation {
  id: string
  resourceId: string
  resourceName: string
  taskId: string
  taskTitle: string
  allocatedHours: number
  startDate: Date
  endDate: Date
  priority: "low" | "medium" | "high" | "critical"
  skillMatch: number // 0-100
  workloadImpact: number // 0-100
}

export interface ResourceOptimization {
  allocations: ResourceAllocation[]
  reallocationSuggestions: Array<{
    fromResource: string
    toResource: string
    taskId: string
    reason: string
    impact: "low" | "medium" | "high"
    skillGap: number
  }>
  workloadBalancing: Array<{
    resourceId: string
    currentUtilization: number
    targetUtilization: number
    adjustments: string[]
  }>
  skillGapAnalysis: Array<{
    skill: string
    demand: number
    supply: number
    gap: number
    recommendations: string[]
  }>
  urgentRequests: Array<{
    teamId: string
    requestType: string
    urgency: "low" | "medium" | "high" | "critical"
    recommendation: string
  }>
}

export class ResourceAllocationAgent extends BaseAgent {
  private resources: Map<string, any> = new Map()
  private allocations: Map<string, ResourceAllocation> = new Map()
  private skillMatrix: Map<string, string[]> = new Map()
  private workloadHistory: Map<string, number[]> = new Map()

  constructor() {
    super("resource-allocator", "Resource Allocation Agent")
  }

  async process(data: {
    resources: any[]
    tasks: any[]
    teams: any[]
    currentAllocations: ResourceAllocation[]
    skillRequirements: any[]
  }): Promise<ResourceOptimization> {
    this.updateState({ status: "processing", currentTask: "Optimizing resource allocation" })

    // Update internal state
    data.resources.forEach((resource) => {
      this.resources.set(resource.id, resource)
      this.skillMatrix.set(resource.id, resource.skills || [])
    })

    data.currentAllocations.forEach((allocation) => this.allocations.set(allocation.id, allocation))

    // Analyze current resource utilization using rule-based approach
    const utilizationAnalysis = await this.analyzeResourceUtilizationRuleBased(data)

    // Generate optimal allocations
    const optimalAllocations = await this.generateOptimalAllocations(data)

    // Identify reallocation opportunities
    const reallocationSuggestions = await this.identifyReallocationOpportunities(data)

    // Balance workloads
    const workloadBalancing = await this.balanceWorkloads(data)

    // Analyze skill gaps
    const skillGapAnalysis = await this.analyzeSkillGaps(data)

    // Process urgent requests
    const urgentRequests = await this.processUrgentRequests()

    const optimization: ResourceOptimization = {
      allocations: optimalAllocations,
      reallocationSuggestions,
      workloadBalancing,
      skillGapAnalysis,
      urgentRequests,
    }

    // Communicate resource changes to other agents
    await this.communicateResourceChanges(optimization)

    this.updateState({
      status: "active",
      confidence: utilizationAnalysis.confidence,
      currentTask: "Monitoring resource allocation",
    })

    return optimization
  }

  private async analyzeResourceUtilizationRuleBased(data: any) {
    const resources = data.resources || []
    const currentAllocations = data.currentAllocations || []
    const tasks = data.tasks || []

    // Calculate utilization metrics
    const utilizationMetrics = this.calculateUtilizationMetrics(resources, currentAllocations)

    // Identify bottlenecks
    const bottlenecks = this.identifyResourceBottlenecks(resources, currentAllocations)

    // Analyze skill distribution
    const skillDistribution = this.analyzeSkillDistribution(resources, tasks, data.skillRequirements || [])

    // Calculate workload variance
    const workloadVariance = this.calculateWorkloadVariance(resources, currentAllocations)

    // Generate insights based on analysis
    const insights = this.generateResourceInsights(utilizationMetrics, bottlenecks, skillDistribution, workloadVariance)

    // Calculate confidence based on data quality
    const confidence = this.calculateAnalysisConfidence(resources, currentAllocations, tasks)

    return {
      confidence,
      utilization: utilizationMetrics.overall,
      bottlenecks,
      insights,
      skillDistribution,
      workloadVariance,
    }
  }

  private calculateUtilizationMetrics(resources: any[], allocations: ResourceAllocation[]) {
    if (resources.length === 0) {
      return { overall: 0, individual: [], overallocated: 0, underallocated: 0 }
    }

    const individual = resources.map((resource) => {
      const resourceAllocations = allocations.filter((alloc) => alloc.resourceId === resource.id)
      const totalHours = resourceAllocations.reduce((sum, alloc) => sum + alloc.allocatedHours, 0)
      const capacity = resource.capacity || 40
      const utilization = Math.min(150, (totalHours / capacity) * 100) // Cap at 150%

      return {
        resourceId: resource.id,
        resourceName: resource.name,
        utilization,
        totalHours,
        capacity,
        status: utilization > 100 ? "overallocated" : utilization < 60 ? "underallocated" : "optimal",
      }
    })

    const overall = individual.reduce((sum, item) => sum + Math.min(100, item.utilization), 0) / resources.length
    const overallocated = individual.filter((item) => item.utilization > 100).length
    const underallocated = individual.filter((item) => item.utilization < 60).length

    return { overall: Math.round(overall), individual, overallocated, underallocated }
  }

  private identifyResourceBottlenecks(resources: any[], allocations: ResourceAllocation[]): string[] {
    const bottlenecks: string[] = []

    for (const resource of resources) {
      const resourceAllocations = allocations.filter((alloc) => alloc.resourceId === resource.id)
      const totalHours = resourceAllocations.reduce((hours, alloc) => hours + alloc.allocatedHours, 0)
      const capacity = resource.capacity || 40
      const utilization = (totalHours / capacity) * 100

      if (utilization > 120) {
        bottlenecks.push(
          `${resource.name} is severely overallocated at ${Math.round(utilization)}% (${Math.round(utilization - 100)}% over capacity)`,
        )
      } else if (utilization > 100) {
        bottlenecks.push(
          `${resource.name} is overallocated at ${Math.round(utilization)}% (${Math.round(utilization - 100)}% over capacity)`,
        )
      } else if (utilization < 40) {
        bottlenecks.push(
          `${resource.name} is significantly underutilized at ${Math.round(utilization)}% (${Math.round(60 - utilization)}% below target)`,
        )
      } else if (utilization < 60) {
        bottlenecks.push(
          `${resource.name} is underutilized at ${Math.round(utilization)}% (${Math.round(60 - utilization)}% below target)`,
        )
      }

      // Check for skill mismatches
      const criticalTasks = resourceAllocations.filter(
        (alloc) => alloc.priority === "critical" || alloc.priority === "high",
      )
      const lowSkillMatchTasks = criticalTasks.filter((alloc) => alloc.skillMatch < 70)

      if (lowSkillMatchTasks.length > 0) {
        bottlenecks.push(
          `${resource.name} has ${lowSkillMatchTasks.length} critical tasks with poor skill match (<70%)`,
        )
      }
    }

    return bottlenecks
  }

  private analyzeSkillDistribution(resources: any[], tasks: any[], skillRequirements: any[]) {
    const skillDemand = new Map<string, number>()
    const skillSupply = new Map<string, number>()
    const skillUtilization = new Map<string, number>()

    // Calculate skill demand from tasks
    skillRequirements.forEach((req) => {
      const current = skillDemand.get(req.skill) || 0
      skillDemand.set(req.skill, current + (req.importance || 1))
    })

    // Calculate skill supply from resources
    resources.forEach((resource) => {
      ;(resource.skills || []).forEach((skill: string) => {
        const current = skillSupply.get(skill) || 0
        const proficiency = resource.skillLevels?.[skill] || 1
        skillSupply.set(skill, current + proficiency)
      })
    })

    // Calculate skill utilization
    const allSkills = new Set([...skillDemand.keys(), ...skillSupply.keys()])
    allSkills.forEach((skill) => {
      const demand = skillDemand.get(skill) || 0
      const supply = skillSupply.get(skill) || 0
      const utilization = supply > 0 ? Math.min(100, (demand / supply) * 100) : 0
      skillUtilization.set(skill, utilization)
    })

    return {
      demand: Object.fromEntries(skillDemand),
      supply: Object.fromEntries(skillSupply),
      utilization: Object.fromEntries(skillUtilization),
      criticalShortages: Array.from(allSkills).filter((skill) => {
        const demand = skillDemand.get(skill) || 0
        const supply = skillSupply.get(skill) || 0
        return demand > supply * 1.2 // 20% shortage threshold
      }),
      surplusSkills: Array.from(allSkills).filter((skill) => {
        const demand = skillDemand.get(skill) || 0
        const supply = skillSupply.get(skill) || 0
        return supply > demand * 1.5 // 50% surplus threshold
      }),
    }
  }

  private calculateWorkloadVariance(resources: any[], allocations: ResourceAllocation[]) {
    if (resources.length === 0) return { variance: 0, standardDeviation: 0, coefficient: 0 }

    const utilizations = resources.map((resource) => {
      const resourceAllocations = allocations.filter((alloc) => alloc.resourceId === resource.id)
      const totalHours = resourceAllocations.reduce((sum, alloc) => sum + alloc.allocatedHours, 0)
      const capacity = resource.capacity || 40
      return (totalHours / capacity) * 100
    })

    const mean = utilizations.reduce((sum, util) => sum + util, 0) / utilizations.length
    const variance = utilizations.reduce((sum, util) => sum + Math.pow(util - mean, 2), 0) / utilizations.length
    const standardDeviation = Math.sqrt(variance)
    const coefficient = mean > 0 ? standardDeviation / mean : 0

    return {
      variance: Math.round(variance),
      standardDeviation: Math.round(standardDeviation),
      coefficient: Math.round(coefficient * 100) / 100,
      balance: coefficient < 0.2 ? "excellent" : coefficient < 0.4 ? "good" : coefficient < 0.6 ? "fair" : "poor",
    }
  }

  private generateResourceInsights(
    utilizationMetrics: any,
    bottlenecks: string[],
    skillDistribution: any,
    workloadVariance: any,
  ) {
    const insights: string[] = []

    // Overall utilization insights
    if (utilizationMetrics.overall > 90) {
      insights.push(`High overall resource utilization at ${utilizationMetrics.overall}% - monitor for burnout risk`)
    } else if (utilizationMetrics.overall < 60) {
      insights.push(
        `Low overall resource utilization at ${utilizationMetrics.overall}% - opportunity for additional work`,
      )
    } else {
      insights.push(`Resource utilization is well-balanced at ${utilizationMetrics.overall}%`)
    }

    // Allocation balance insights
    if (utilizationMetrics.overallocated > 0) {
      insights.push(`${utilizationMetrics.overallocated} resources are overallocated - immediate rebalancing needed`)
    }

    if (utilizationMetrics.underallocated > 0) {
      insights.push(
        `${utilizationMetrics.underallocated} resources are underutilized - consider additional task assignment`,
      )
    }

    // Skill distribution insights
    if (skillDistribution.criticalShortages.length > 0) {
      insights.push(`Critical skill shortages detected: ${skillDistribution.criticalShortages.slice(0, 3).join(", ")}`)
    }

    if (skillDistribution.surplusSkills.length > 0) {
      insights.push(
        `Surplus skills available for cross-training: ${skillDistribution.surplusSkills.slice(0, 3).join(", ")}`,
      )
    }

    // Workload variance insights
    if (workloadVariance.balance === "poor") {
      insights.push(`High workload variance (${workloadVariance.coefficient}) indicates uneven distribution`)
    } else if (workloadVariance.balance === "excellent") {
      insights.push(`Excellent workload balance achieved (variance: ${workloadVariance.coefficient})`)
    }

    // Bottleneck insights
    if (bottlenecks.length > 0) {
      insights.push(`${bottlenecks.length} resource bottlenecks identified requiring immediate attention`)
    } else {
      insights.push("No critical resource bottlenecks detected - allocation appears optimal")
    }

    return insights.slice(0, 8) // Limit to top 8 insights
  }

  private calculateAnalysisConfidence(resources: any[], allocations: ResourceAllocation[], tasks: any[]) {
    let confidence = 100

    // Reduce confidence based on data quality
    if (resources.length === 0) confidence -= 50
    if (allocations.length === 0) confidence -= 30
    if (tasks.length === 0) confidence -= 20

    // Reduce confidence for missing skill data
    const resourcesWithSkills = resources.filter((r) => r.skills && r.skills.length > 0).length
    if (resources.length > 0) {
      const skillDataQuality = resourcesWithSkills / resources.length
      confidence -= (1 - skillDataQuality) * 20
    }

    // Reduce confidence for missing capacity data
    const resourcesWithCapacity = resources.filter((r) => r.capacity && r.capacity > 0).length
    if (resources.length > 0) {
      const capacityDataQuality = resourcesWithCapacity / resources.length
      confidence -= (1 - capacityDataQuality) * 15
    }

    return Math.max(50, Math.min(100, Math.round(confidence)))
  }

  private calculateOverallUtilization(resources: any[], allocations: ResourceAllocation[]): number {
    if (resources.length === 0) return 0

    const totalUtilization = resources.reduce((sum, resource) => {
      const resourceAllocations = allocations.filter((alloc) => alloc.resourceId === resource.id)
      const totalHours = resourceAllocations.reduce((hours, alloc) => hours + alloc.allocatedHours, 0)
      const capacity = resource.capacity || 40 // Default 40 hours per week

      return sum + Math.min(100, (totalHours / capacity) * 100)
    }, 0)

    return Math.round(totalUtilization / resources.length)
  }

  private async generateOptimalAllocations(data: any): Promise<ResourceAllocation[]> {
    const optimalAllocations: ResourceAllocation[] = []
    const unallocatedTasks = data.tasks.filter(
      (task: any) => !data.currentAllocations.some((alloc: ResourceAllocation) => alloc.taskId === task.id),
    )

    for (const task of unallocatedTasks) {
      const bestResource = this.findBestResourceForTask(task, data.resources, data.skillRequirements)

      if (bestResource) {
        const allocation: ResourceAllocation = {
          id: `alloc-${task.id}-${bestResource.id}-${Date.now()}`,
          resourceId: bestResource.id,
          resourceName: bestResource.name,
          taskId: task.id,
          taskTitle: task.title,
          allocatedHours: task.estimatedHours || 8,
          startDate: new Date(task.startDate),
          endDate: new Date(task.endDate),
          priority: task.priority || "medium",
          skillMatch: this.calculateSkillMatch(task, bestResource, data.skillRequirements),
          workloadImpact: this.calculateWorkloadImpact(bestResource, task.estimatedHours || 8),
        }

        optimalAllocations.push(allocation)
      }
    }

    return optimalAllocations.slice(0, 20) // Limit to top 20 allocations
  }

  private findBestResourceForTask(task: any, resources: any[], skillRequirements: any[]): any | null {
    const taskSkills = skillRequirements.filter((req) => req.taskId === task.id).map((req) => req.skill)

    let bestResource = null
    let bestScore = 0

    for (const resource of resources) {
      if (resource.availability === "unavailable") continue

      const skillMatch = this.calculateSkillMatch(task, resource, skillRequirements)
      const workloadScore = this.calculateWorkloadScore(resource)
      const priorityBonus = task.priority === "critical" ? 20 : task.priority === "high" ? 10 : 0

      const totalScore = skillMatch * 0.5 + workloadScore * 0.3 + priorityBonus * 0.2

      if (totalScore > bestScore) {
        bestScore = totalScore
        bestResource = resource
      }
    }

    return bestResource
  }

  private calculateSkillMatch(task: any, resource: any, skillRequirements: any[]): number {
    const requiredSkills = skillRequirements.filter((req) => req.taskId === task.id).map((req) => req.skill)

    if (requiredSkills.length === 0) return 80 // Default score if no specific skills required

    const resourceSkills = resource.skills || []
    const matchedSkills = requiredSkills.filter((skill) =>
      resourceSkills.some((rSkill: string) => rSkill.toLowerCase().includes(skill.toLowerCase())),
    )

    return Math.round((matchedSkills.length / requiredSkills.length) * 100)
  }

  private calculateWorkloadScore(resource: any): number {
    const currentAllocations = Array.from(this.allocations.values()).filter((alloc) => alloc.resourceId === resource.id)

    const totalHours = currentAllocations.reduce((sum, alloc) => sum + alloc.allocatedHours, 0)
    const capacity = resource.capacity || 40
    const utilization = (totalHours / capacity) * 100

    // Optimal utilization is around 80%
    if (utilization <= 80) {
      return 100 - utilization // Higher score for lower utilization
    } else {
      return Math.max(0, 100 - (utilization - 80) * 2) // Penalty for over-utilization
    }
  }

  private calculateWorkloadImpact(resource: any, additionalHours: number): number {
    const currentAllocations = Array.from(this.allocations.values()).filter((alloc) => alloc.resourceId === resource.id)

    const currentHours = currentAllocations.reduce((sum, alloc) => sum + alloc.allocatedHours, 0)
    const newTotalHours = currentHours + additionalHours
    const capacity = resource.capacity || 40

    return Math.round((newTotalHours / capacity) * 100)
  }

  private async identifyReallocationOpportunities(data: any) {
    const suggestions = []
    const overallocatedResources = data.resources.filter((resource: any) => {
      const allocations = data.currentAllocations.filter(
        (alloc: ResourceAllocation) => alloc.resourceId === resource.id,
      )
      const totalHours = allocations.reduce((sum, alloc) => sum + alloc.allocatedHours, 0)
      return totalHours / (resource.capacity || 40) > 1.1 // More than 110% utilized
    })

    const underallocatedResources = data.resources.filter((resource: any) => {
      const allocations = data.currentAllocations.filter(
        (alloc: ResourceAllocation) => alloc.resourceId === resource.id,
      )
      const totalHours = allocations.reduce((sum, alloc) => sum + alloc.allocatedHours, 0)
      return totalHours / (resource.capacity || 40) < 0.6 // Less than 60% utilized
    })

    for (const overResource of overallocatedResources) {
      const overAllocations = data.currentAllocations.filter(
        (alloc: ResourceAllocation) => alloc.resourceId === overResource.id,
      )

      // Find tasks that can be moved to underallocated resources
      for (const allocation of overAllocations) {
        if (allocation.priority !== "critical") {
          const suitableResource = underallocatedResources.find((underResource) => {
            const skillMatch = this.calculateSkillMatch(
              { id: allocation.taskId },
              underResource,
              data.skillRequirements,
            )
            return skillMatch >= 70 // At least 70% skill match
          })

          if (suitableResource) {
            suggestions.push({
              fromResource: overResource.id,
              toResource: suitableResource.id,
              taskId: allocation.taskId,
              reason: `Balance workload: ${overResource.name} is overallocated, ${suitableResource.name} has capacity`,
              impact: "medium",
              skillGap:
                100 - this.calculateSkillMatch({ id: allocation.taskId }, suitableResource, data.skillRequirements),
            })
          }
        }
      }
    }

    return suggestions.slice(0, 10) // Top 10 suggestions
  }

  private async balanceWorkloads(data: any) {
    const balancing = []

    for (const resource of data.resources) {
      const allocations = data.currentAllocations.filter(
        (alloc: ResourceAllocation) => alloc.resourceId === resource.id,
      )
      const totalHours = allocations.reduce((sum, alloc) => sum + alloc.allocatedHours, 0)
      const capacity = resource.capacity || 40
      const currentUtilization = Math.round((totalHours / capacity) * 100)

      let targetUtilization = 80 // Target 80% utilization
      const adjustments: string[] = []

      if (currentUtilization > 100) {
        adjustments.push(`Reduce workload by ${currentUtilization - targetUtilization}%`)
        adjustments.push("Consider reassigning non-critical tasks")
        adjustments.push("Extend deadlines for affected tasks")
      } else if (currentUtilization < 60) {
        targetUtilization = 75
        adjustments.push(`Increase workload by ${targetUtilization - currentUtilization}%`)
        adjustments.push("Assign additional tasks matching skill set")
        adjustments.push("Consider cross-training opportunities")
      } else {
        adjustments.push("Workload is well-balanced")
        adjustments.push("Monitor for any changes in task requirements")
      }

      if (adjustments.length > 1) {
        balancing.push({
          resourceId: resource.id,
          currentUtilization,
          targetUtilization,
          adjustments,
        })
      }
    }

    return balancing
  }

  private async analyzeSkillGaps(data: any) {
    const skillDemand = new Map<string, number>()
    const skillSupply = new Map<string, number>()

    // Calculate skill demand from tasks
    for (const requirement of data.skillRequirements) {
      const current = skillDemand.get(requirement.skill) || 0
      skillDemand.set(requirement.skill, current + 1)
    }

    // Calculate skill supply from resources
    for (const resource of data.resources) {
      for (const skill of resource.skills || []) {
        const current = skillSupply.get(skill) || 0
        skillSupply.set(skill, current + 1)
      }
    }

    const analysis = []
    const allSkills = new Set([...skillDemand.keys(), ...skillSupply.keys()])

    for (const skill of allSkills) {
      const demand = skillDemand.get(skill) || 0
      const supply = skillSupply.get(skill) || 0
      const gap = demand - supply

      if (Math.abs(gap) > 0) {
        const recommendations: string[] = []

        if (gap > 0) {
          recommendations.push(`Hire ${gap} additional resource(s) with ${skill} skills`)
          recommendations.push(`Provide ${skill} training to existing team members`)
          recommendations.push("Consider outsourcing or consulting services")
        } else {
          recommendations.push(`${Math.abs(gap)} excess resource(s) with ${skill} skills`)
          recommendations.push("Consider cross-training in other needed skills")
          recommendations.push("Utilize for knowledge transfer and mentoring")
        }

        analysis.push({
          skill,
          demand,
          supply,
          gap,
          recommendations,
        })
      }
    }

    return analysis.slice(0, 10) // Top 10 skill gaps
  }

  private async processUrgentRequests() {
    const urgentRequests = []

    // Process messages from message queue for urgent requests
    const urgentMessages = this.messageQueue.filter((msg) => msg.type === "resource_request" && msg.priority === "high")

    for (const message of urgentMessages) {
      const data = message.data
      let recommendation = ""

      switch (data.requestType) {
        case "additional_capacity":
          recommendation = "Consider hiring temporary contractors or extending deadlines"
          break
        case "skill_shortage":
          recommendation = "Provide immediate training or bring in consultants"
          break
        case "urgent_reallocation":
          recommendation = "Reassign resources from lower priority tasks immediately"
          break
        default:
          recommendation = "Assess request and provide appropriate resources"
      }

      urgentRequests.push({
        teamId: data.teamId,
        requestType: data.requestType,
        urgency: message.priority,
        recommendation,
      })
    }

    return urgentRequests
  }

  private async communicateResourceChanges(optimization: ResourceOptimization) {
    // Notify teams about resource allocations
    for (const allocation of optimization.allocations) {
      await this.sendMessage(
        `team-${allocation.taskId.split("-")[0]}`,
        "resource_request",
        {
          type: "allocation_update",
          resourceId: allocation.resourceId,
          taskId: allocation.taskId,
          allocatedHours: allocation.allocatedHours,
        },
        "medium",
      )
    }

    // Notify timeline adjuster about resource constraints
    if (optimization.workloadBalancing.some((wb) => wb.currentUtilization > 100)) {
      await this.sendMessage(
        "timeline-adjuster",
        "resource_request",
        {
          type: "capacity_constraint",
          overallocatedResources: optimization.workloadBalancing
            .filter((wb) => wb.currentUtilization > 100)
            .map((wb) => wb.resourceId),
        },
        "high",
      )
    }
  }

  async handleMessage(message: AgentMessage): Promise<void> {
    switch (message.type) {
      case "resource_request":
        await this.handleResourceRequest(message.data)
        break
      case "status_update":
        await this.handleStatusUpdate(message.data)
        break
      default:
        console.log(`Resource allocator received unhandled message type: ${message.type}`)
    }
  }

  private async handleResourceRequest(data: any) {
    // Handle resource requests from other agents
    if (data.urgency === "high") {
      // Find available resources that match requirements
      const availableResources = Array.from(this.resources.values()).filter(
        (resource) => resource.availability === "available",
      )

      if (availableResources.length > 0) {
        // Respond with resource suggestions
        await this.sendMessage(
          data.requestingAgent || "team-" + data.teamId,
          "resource_request",
          {
            type: "resource_suggestion",
            availableResources: availableResources.slice(0, 3),
            teamId: data.teamId,
          },
          "medium",
        )
      }
    }
  }

  private async handleStatusUpdate(data: any) {
    // Update resource utilization based on status updates
    if (data.taskCompletion) {
      // Free up resources from completed tasks
      const completedAllocations = Array.from(this.allocations.values()).filter(
        (alloc) => data.completedTasks && data.completedTasks.includes(alloc.taskId),
      )

      for (const allocation of completedAllocations) {
        this.allocations.delete(allocation.id)
      }
    }
  }

  // Public methods
  getCurrentAllocations(): ResourceAllocation[] {
    return Array.from(this.allocations.values())
  }

  getResourceUtilization(resourceId: string): number {
    const allocations = Array.from(this.allocations.values()).filter((alloc) => alloc.resourceId === resourceId)
    const totalHours = allocations.reduce((sum, alloc) => sum + alloc.allocatedHours, 0)
    const resource = this.resources.get(resourceId)
    const capacity = resource?.capacity || 40

    return Math.round((totalHours / capacity) * 100)
  }

  getSkillMatrix(): Map<string, string[]> {
    return new Map(this.skillMatrix)
  }
}
