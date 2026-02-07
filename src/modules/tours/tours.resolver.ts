import { Resolver, Query, Mutation, Args, Int, Context } from "@nestjs/graphql";
import { UseGuards } from "@nestjs/common";
import { ToursService } from "./tours.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";
import { TourPackageType } from "./dto/tour-package.type";
import { TourCategoryType } from "./dto/tour-category.type";
import { TourBookingType } from "./dto/tour-booking.type";
import { SearchToursInput } from "./dto/search-tours.input";
import { CreateTourPackageInput } from "./dto/create-tour-package.input";
import { UpdateTourPackageInput } from "./dto/update-tour-package.input";
import { CreateTourBookingInput } from "./dto/create-tour-booking.input";
import { CreateBookingData } from "./dto/create-tour-booking.dto";
import { CreateTourCategoryInput } from "./dto/create-tour-category.input";
import { TourStatsType } from "./dto/tour-stats.type";

@Resolver()
export class ToursResolver {
  constructor(private readonly toursService: ToursService) {}


  @Query(() => [TourCategoryType])
  async tourCategories(
    @Args("active", { nullable: true, defaultValue: true }) active: boolean,
  ) {
    return this.toursService.findAllCategories(active);
  }

  @Query(() => [TourPackageType])
  async featuredTours(
    @Args("limit", { type: () => Int, nullable: true }) limit?: number,
  ) {
    return this.toursService.getFeaturedTours(limit || 6);
  }

  // ========== PROTECTED QUERIES ==========

  @Query(() => [TourBookingType])
  @UseGuards(JwtAuthGuard)
  async myTourBookings(
    @Context() context: any,
    @Args("status", { nullable: true }) status?: string,
  ) {
    const userId = context.req.user.id;
    return this.toursService.getUserBookings(userId, { status });
  }




  @Mutation(() => TourCategoryType)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async createTourCategory(@Args("data") data: CreateTourCategoryInput) {
    return this.toursService.createCategory(data);
  }
  // ========== USER MUTATIONS ==========

  @Mutation(() => TourBookingType)
  @UseGuards(JwtAuthGuard)
  async createTourBooking(
    @Args("data") data: CreateTourBookingInput,
    @Context() context: any,
  ) {
    // Create the data object for the service
    const bookingData: CreateBookingData = {
      user_id: context.req.user.id,
      tour_package_id: data.tour_package_id,
      departure_id: data.departure_id,
      total_participants: data.total_participants,
      participants_details: data.participants_details,
      special_requirements: data.special_requirements,
      payment_method: data.payment_method,
    };

    return this.toursService.createBooking(bookingData);
  }


  //  =================================



   @Mutation(() => TourPackageType)
  async createTourPackage(
    @Args('input') input: CreateTourPackageInput,
  ) {
    // Convert GraphQL input to DTO
    const createDto = {
      ...input,
      itinerary: input.itinerary || [],
      gallery: input.gallery || [],
      destination_ids: input.destination_ids || [],
    };
    return this.toursService.create(createDto);
  }

  @Query(() => [TourPackageType])
  async tourPackages(
    @Args('input', { nullable: true }) input?: SearchToursInput,
  ) {
    const searchDto = input ? {
      ...input,
      search: input.search || undefined,
    } : {};
    return this.toursService.findAll(searchDto);
  }

  @Query(() => TourStatsType)
  async tourStats() {
    return this.toursService.getStats();
  }

  @Query(() => TourPackageType)
  async tourPackage(@Args('id', { type: () => Int }) id: number) {
    return this.toursService.findOne(id);
  }

  @Query(() => TourPackageType)
  async tourPackageBySlug(@Args('slug') slug: string) {
    return this.toursService.findBySlug(slug);
  }

  @Mutation(() => TourPackageType)
  async updateTourPackage(
    @Args('id', { type: () => Int }) id: number,
    @Args('input') input: UpdateTourPackageInput,
  ) {
    const updateDto = {
      ...input,
      itinerary: input.itinerary || undefined,
      gallery: input.gallery || undefined,
      destination_ids: input.destination_ids || undefined,
    };
    return this.toursService.update(id, updateDto);
  }

  @Mutation(() => TourPackageType)
  async deleteTourPackage(@Args('id', { type: () => Int }) id: number) {
    await this.toursService.remove(id);
    return this.toursService.findOne(id);
  }

}
