package com.example.board.domain;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

/**
 * board 테이블과 매핑되는 도메인 클래스.
 * MyBatis 는 map-underscore-to-camel-case 설정 덕분에
 * DB 컬럼 view_count <-> 자바 필드 viewCount 를 자동으로 매핑해준다.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Board {

    private Long id;
    private String title;
    private String content;
    private String writer;
    private int viewCount;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
