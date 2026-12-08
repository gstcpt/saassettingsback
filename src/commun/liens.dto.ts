import { ApiProperty } from "@nestjs/swagger";
import { ArrayUnique, IsArray, IsInt } from "class-validator";

/** Body of PUT `/<entity>/:id/<relation>`: the complete set of linked ids. */
export class RemplacerLiens {
  @ApiProperty({ type: [Number], example: [1, 2, 3] })
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  ids!: number[];
}
